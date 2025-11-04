// src/services/analytics.service.js
const db = require('../config/database');
const redis = require('../config/redis');
const kafka = require('../config/kafka');
const logger = require('../utils/logger');

class AnalyticsService {
  constructor() {
    this.setupConsumers();
  }

  setupConsumers() {
    kafka.subscribe('analytics.track', this.handleAnalyticsEvent.bind(this));
  }

  async handleAnalyticsEvent(message) {
    const { event, properties, userId, timestamp } = message;

    try {
      // Store event in database
      await this.storeEvent(event, properties, userId, timestamp);

      // Update real-time analytics
      await this.updateRealTimeMetrics(event, properties);

      // Update user behavior analytics
      if (userId) {
        await this.updateUserBehavior(userId, event, properties);
      }

      logger.debug('Analytics event processed:', { event, userId });
    } catch (error) {
      logger.error('Error processing analytics event:', error);
    }
  }

  async storeEvent(event, properties, userId, timestamp) {
    await db.client.analyticsEvent.create({
      data: {
        event,
        properties: properties || {},
        userId,
        timestamp: timestamp ? new Date(timestamp) : new Date()
      }
    });
  }

  async updateRealTimeMetrics(event, properties) {
    const today = new Date().toISOString().split('T')[0];
    const key = `analytics:realtime:${today}:${event}`;

    await redis.hIncrBy(key, 'count', 1);
    
    if (properties) {
      for (const [prop, value] of Object.entries(properties)) {
        if (typeof value === 'number') {
          await redis.hIncrBy(key, `sum_${prop}`, value);
        }
      }
    }

    // Set expiration at end of day
    const now = new Date();
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);
    const ttl = Math.floor((endOfDay - now) / 1000);
    
    await redis.expire(key, ttl);
  }

  async updateUserBehavior(userId, event, properties) {
    const key = `user:behavior:${userId}`;
    
    // Track user events
    await redis.lPush(`${key}:events`, JSON.stringify({
      event,
      properties,
      timestamp: new Date().toISOString()
    }));

    // Keep only last 100 events
    await redis.lTrim(`${key}:events`, 0, 99);

    // Update event counts
    await redis.hIncrBy(`${key}:counts`, event, 1);
  }

  async getEventAnalytics(eventId, period = '30d') {
    const startDate = this.getStartDate(period);
    
    const analytics = await db.client.eventAnalytics.findMany({
      where: {
        eventId,
        date: { gte: startDate }
      },
      orderBy: { date: 'asc' }
    });

    const summary = this.calculateEventSummary(analytics);
    const trends = this.calculateTrends(analytics);

    return {
      data: analytics,
      summary,
      trends,
      period
    };
  }

  getStartDate(period) {
    const now = new Date();
    const startDate = new Date(now);

    switch (period) {
      case '7d':
        startDate.setDate(now.getDate() - 7);
        break;
      case '30d':
        startDate.setDate(now.getDate() - 30);
        break;
      case '90d':
        startDate.setDate(now.getDate() - 90);
        break;
      default:
        startDate.setDate(now.getDate() - 30);
    }

    return startDate;
  }

  calculateEventSummary(analytics) {
    return analytics.reduce((summary, day) => ({
      totalPageViews: summary.totalPageViews + day.pageViews,
      totalUniqueVisitors: summary.totalUniqueVisitors + day.uniqueVisitors,
      totalRegistrations: summary.totalRegistrations + day.registrations,
      totalTicketSales: summary.totalTicketSales + day.ticketSales,
      totalRevenue: summary.totalRevenue + day.revenue,
      averageConversionRate: summary.averageConversionRate + day.conversionRate
    }), {
      totalPageViews: 0,
      totalUniqueVisitors: 0,
      totalRegistrations: 0,
      totalTicketSales: 0,
      totalRevenue: 0,
      averageConversionRate: 0
    });
  }

  calculateTrends(analytics) {
    if (analytics.length < 2) {
      return { growth: 0, trend: 'stable' };
    }

    const recent = analytics.slice(-7); // Last 7 days
    const previous = analytics.slice(-14, -7); // Previous 7 days

    const recentAvg = this.calculateAverage(recent);
    const previousAvg = this.calculateAverage(previous);

    const growth = previousAvg > 0 ? ((recentAvg - previousAvg) / previousAvg) * 100 : 0;

    return {
      growth: Math.round(growth * 100) / 100,
      trend: growth > 0 ? 'up' : growth < 0 ? 'down' : 'stable'
    };
  }

  calculateAverage(days) {
    if (days.length === 0) return 0;
    
    const total = days.reduce((sum, day) => sum + day.pageViews, 0);
    return total / days.length;
  }

  async getUserEngagement(userId) {
    const key = `user:behavior:${userId}`;
    
    const [events, counts] = await Promise.all([
      redis.lRange(`${key}:events`, 0, -1),
      redis.hGetAll(`${key}:counts`)
    ]);

    const parsedEvents = events.map(event => JSON.parse(event));
    
    const engagementScore = this.calculateEngagementScore(parsedEvents, counts);

    return {
      events: parsedEvents,
      eventCounts: counts,
      engagementScore,
      lastActive: parsedEvents[0]?.timestamp
    };
  }

  calculateEngagementScore(events, counts) {
    let score = 0;
    
    // Weight different events
    const weights = {
      'user.login': 1,
      'event.view': 2,
      'session.attend': 3,
      'booking.create': 5,
      'payment.complete': 10
    };

    for (const [event, count] of Object.entries(counts)) {
      score += (weights[event] || 1) * parseInt(count);
    }

    return Math.min(score, 100); // Cap at 100
  }

  async getPlatformAnalytics(period = '30d') {
    const startDate = this.getStartDate(period);
    
    const [
      totalUsers,
      totalEvents,
      totalBookings,
      totalRevenue,
      userGrowth
    ] = await Promise.all([
      db.client.user.count(),
      db.client.event.count({
        where: { createdAt: { gte: startDate } }
      }),
      db.client.booking.count({
        where: { bookedAt: { gte: startDate } }
      }),
      db.client.payment.aggregate({
        where: {
          status: 'COMPLETED',
          createdAt: { gte: startDate }
        },
        _sum: { amount: true }
      }),
      this.getUserGrowth(startDate)
    ]);

    return {
      totalUsers,
      totalEvents,
      totalBookings,
      totalRevenue: totalRevenue._sum.amount || 0,
      userGrowth,
      period
    };
  }

  async getUserGrowth(startDate) {
    const currentPeriod = await db.client.user.count({
      where: { createdAt: { gte: startDate } }
    });

    const previousStartDate = new Date(startDate);
    const previousEndDate = new Date(startDate);
    previousStartDate.setDate(previousStartDate.getDate() - (new Date().getDate() - startDate.getDate()));

    const previousPeriod = await db.client.user.count({
      where: {
        createdAt: {
          gte: previousStartDate,
          lt: previousEndDate
        }
      }
    });

    return previousPeriod > 0 ? 
      ((currentPeriod - previousPeriod) / previousPeriod) * 100 : 0;
  }

  async generateAIInsights(eventId) {
    const analytics = await this.getEventAnalytics(eventId);
    const event = await db.client.event.findUnique({
      where: { id: eventId },
      include: {
        sessions: {
          include: {
            feedback: true
          }
        }
      }
    });

    const insights = [];

    // Engagement prediction
    const engagementPrediction = this.predictEngagement(analytics);
    if (engagementPrediction) {
      insights.push({
        type: 'engagement_prediction',
        title: 'Attendance Prediction',
        description: `Based on current trends, expected attendance is ${engagementPrediction.expected} with ${engagementPrediction.confidence}% confidence`,
        data: engagementPrediction,
        confidence: engagementPrediction.confidence / 100
      });
    }

    // Session recommendations
    const sessionRecommendations = this.analyzeSessions(event.sessions);
    if (sessionRecommendations.length > 0) {
      insights.push({
        type: 'session_recommendation',
        title: 'Session Optimization',
        description: 'Recommendations to improve session engagement',
        data: sessionRecommendations,
        confidence: 0.85
      });
    }

    // Save insights
    for (const insight of insights) {
      await db.client.aIInsight.create({
        data: {
          eventId,
          ...insight,
          generatedAt: new Date()
        }
      });
    }

    return insights;
  }

  predictEngagement(analytics) {
    // Simplified prediction algorithm
    const recentData = analytics.data.slice(-7);
    if (recentData.length === 0) return null;

    const avgRegistrations = recentData.reduce((sum, day) => sum + day.registrations, 0) / recentData.length;
    const growthTrend = this.calculateTrends(recentData).growth;

    const expected = Math.round(avgRegistrations * (1 + growthTrend / 100));
    const confidence = Math.min(85 + Math.abs(growthTrend), 95);

    return { expected, confidence };
  }

  analyzeSessions(sessions) {
    const recommendations = [];

    sessions.forEach(session => {
      const avgRating = session.feedback.length > 0 ?
        session.feedback.reduce((sum, f) => sum + f.rating, 0) / session.feedback.length : 0;

      if (avgRating < 3.5) {
        recommendations.push({
          sessionId: session.id,
          sessionTitle: session.title,
          issue: 'Low attendee satisfaction',
          suggestion: 'Consider revising content or speaker'
        });
      }

      if (session.feedback.length < 5) {
        recommendations.push({
          sessionId: session.id,
          sessionTitle: session.title,
          issue: 'Limited feedback',
          suggestion: 'Encourage more attendees to provide feedback'
        });
      }
    });

    return recommendations;
  }
}

module.exports = new AnalyticsService();