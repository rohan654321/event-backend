// src/jobs/analytics.jobs.js
const cron = require('node-cron');
const db = require('../config/database');
const redis = require('../config/redis');
const analyticsService = require('../services/analytics.service');
const logger = require('../utils/logger');

class AnalyticsJobs {
  constructor() {
    this.setupJobs();
  }

  setupJobs() {
    // Update event analytics every hour
    cron.schedule('0 * * * *', this.updateEventAnalytics.bind(this));

    // Generate AI insights daily at 2 AM
    cron.schedule('0 2 * * *', this.generateAIInsights.bind(this));

    // Update platform analytics daily at 3 AM
    cron.schedule('0 3 * * *', this.updatePlatformAnalytics.bind(this));

    // Clean up old analytics data monthly on the 1st at 4 AM
    cron.schedule('0 4 1 * *', this.cleanupAnalyticsData.bind(this));

    logger.info('Analytics jobs scheduled');
  }

  async updateEventAnalytics() {
    try {
      // Get all active events (published or live)
      const activeEvents = await db.client.event.findMany({
        where: {
          status: { in: ['PUBLISHED', 'LIVE'] },
          OR: [
            { endDate: { gte: new Date() } }, // Future events
            { 
              AND: [
                { endDate: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }, // Ended in last 7 days
                { endDate: { lte: new Date() } }
              ]
            }
          ]
        },
        select: { id: true }
      });

      for (const event of activeEvents) {
        try {
          await this.updateSingleEventAnalytics(event.id);
        } catch (error) {
          logger.error(`Failed to update analytics for event ${event.id}:`, error);
        }
      }

      logger.info(`Updated analytics for ${activeEvents.length} events`);
    } catch (error) {
      logger.error('Error in updateEventAnalytics job:', error);
    }
  }

  async updateSingleEventAnalytics(eventId) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Get today's stats
    const [
      pageViews,
      uniqueVisitors,
      registrations,
      ticketSales,
      revenue
    ] = await Promise.all([
      // Page views (from Redis or tracking system)
      redis.get(`analytics:event:${eventId}:page_views:${today.toISOString().split('T')[0]}`) || 0,

      // Unique visitors (from Redis or tracking system)
      redis.get(`analytics:event:${eventId}:unique_visitors:${today.toISOString().split('T')[0]}`) || 0,

      // Registrations (bookings created today)
      db.client.booking.count({
        where: {
          ticket: { eventId },
          bookedAt: {
            gte: today,
            lt: new Date(today.getTime() + 24 * 60 * 60 * 1000)
          }
        }
      }),

      // Ticket sales (quantity of tickets sold today)
      db.client.booking.aggregate({
        where: {
          ticket: { eventId },
          bookedAt: {
            gte: today,
            lt: new Date(today.getTime() + 24 * 60 * 60 * 1000)
          },
          status: { in: ['CONFIRMED', 'CHECKED_IN'] }
        },
        _sum: { quantity: true }
      }),

      // Revenue (from payments today)
      db.client.payment.aggregate({
        where: {
          booking: {
            ticket: { eventId }
          },
          status: 'COMPLETED',
          paidAt: {
            gte: today,
            lt: new Date(today.getTime() + 24 * 60 * 60 * 1000)
          }
        },
        _sum: { amount: true }
      })
    ]);

    // Calculate conversion rate
    const conversionRate = pageViews > 0 ? (registrations / pageViews) * 100 : 0;

    // Update or create analytics record
    await db.client.eventAnalytics.upsert({
      where: {
        eventId_date_period: {
          eventId,
          date: today,
          period: 'DAILY'
        }
      },
      update: {
        pageViews: parseInt(pageViews),
        uniqueVisitors: parseInt(uniqueVisitors),
        registrations,
        ticketSales: ticketSales._sum.quantity || 0,
        revenue: revenue._sum.amount || 0,
        conversionRate
      },
      create: {
        eventId,
        date: today,
        period: 'DAILY',
        pageViews: parseInt(pageViews),
        uniqueVisitors: parseInt(uniqueVisitors),
        registrations,
        ticketSales: ticketSales._sum.quantity || 0,
        revenue: revenue._sum.amount || 0,
        conversionRate
      }
    });

    // Clear analytics cache for this event
    await redis.del(`event:analytics:${eventId}:*`);
  }

  async generateAIInsights() {
    try {
      // Get events that are upcoming or recently ended
      const events = await db.client.event.findMany({
        where: {
          OR: [
            { 
              startDate: { 
                gte: new Date(),
                lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // Next 30 days
              } 
            },
            { 
              endDate: { 
                gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Ended in last 7 days
                lte: new Date() 
              } 
            }
          ],
          status: { in: ['PUBLISHED', 'LIVE', 'COMPLETED'] }
        },
        select: { id: true }
      });

      for (const event of events) {
        try {
          await analyticsService.generateAIInsights(event.id);
          logger.info(`Generated AI insights for event ${event.id}`);
        } catch (error) {
          logger.error(`Failed to generate AI insights for event ${event.id}:`, error);
        }
      }

      logger.info(`Generated AI insights for ${events.length} events`);
    } catch (error) {
      logger.error('Error in generateAIInsights job:', error);
    }
  }

  async updatePlatformAnalytics() {
    try {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      yesterday.setHours(0, 0, 0, 0);

      const [
        totalUsers,
        newUsers,
        totalEvents,
        newEvents,
        totalBookings,
        newBookings,
        totalRevenue,
        dailyRevenue
      ] = await Promise.all([
        // Total users
        db.client.user.count(),

        // New users (yesterday)
        db.client.user.count({
          where: {
            createdAt: {
              gte: yesterday,
              lt: new Date(yesterday.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        }),

        // Total events
        db.client.event.count(),

        // New events (yesterday)
        db.client.event.count({
          where: {
            createdAt: {
              gte: yesterday,
              lt: new Date(yesterday.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        }),

        // Total bookings
        db.client.booking.count(),

        // New bookings (yesterday)
        db.client.booking.count({
          where: {
            bookedAt: {
              gte: yesterday,
              lt: new Date(yesterday.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        }),

        // Total revenue
        db.client.payment.aggregate({
          where: { status: 'COMPLETED' },
          _sum: { amount: true }
        }),

        // Daily revenue (yesterday)
        db.client.payment.aggregate({
          where: {
            status: 'COMPLETED',
            paidAt: {
              gte: yesterday,
              lt: new Date(yesterday.getTime() + 24 * 60 * 60 * 1000)
            }
          },
          _sum: { amount: true }
        })
      ]);

      // Store platform analytics in Redis for quick access
      const platformStats = {
        totalUsers,
        newUsers,
        totalEvents,
        newEvents,
        totalBookings,
        newBookings,
        totalRevenue: totalRevenue._sum.amount || 0,
        dailyRevenue: dailyRevenue._sum.amount || 0,
        updatedAt: new Date().toISOString()
      };

      await redis.set('platform:analytics', platformStats, { EX: 86400 }); // 24 hours

      logger.info('Platform analytics updated', platformStats);
    } catch (error) {
      logger.error('Error in updatePlatformAnalytics job:', error);
    }
  }

  async cleanupAnalyticsData() {
    try {
      const sixMonthsAgo = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);

      // Delete old event analytics
      const deletedAnalytics = await db.client.eventAnalytics.deleteMany({
        where: {
          date: { lt: sixMonthsAgo },
          period: 'DAILY'
        }
      });

      // Delete old AI insights (keep only latest per event)
      const events = await db.client.event.findMany({
        select: { id: true }
      });

      for (const event of events) {
        // Keep only the 10 most recent insights per event
        const insightsToKeep = await db.client.aIInsight.findMany({
          where: { eventId: event.id },
          orderBy: { generatedAt: 'desc' },
          take: 10,
          select: { id: true }
        });

        const keepIds = insightsToKeep.map(insight => insight.id);

        if (keepIds.length > 0) {
          await db.client.aIInsight.deleteMany({
            where: {
              eventId: event.id,
              id: { notIn: keepIds }
            }
          });
        }
      }

      // Clean up old Redis analytics keys
      const oldAnalyticsKeys = await redis.keys('analytics:*');
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

      for (const key of oldAnalyticsKeys) {
        const keyParts = key.split(':');
        const timestamp = keyParts[keyParts.length - 1];
        
        if (!isNaN(timestamp) && parseInt(timestamp) < thirtyDaysAgo) {
          await redis.del(key);
        }
      }

      logger.info(`Cleaned up analytics data: ${deletedAnalytics.count} records deleted`);
    } catch (error) {
      logger.error('Error in cleanupAnalyticsData job:', error);
    }
  }

  async trackEventView(eventId, ipAddress, userAgent, userId = null) {
    try {
      const today = new Date().toISOString().split('T')[0];
      const key = `analytics:event:${eventId}:page_views:${today}`;

      // Increment page views
      await redis.incr(key);

      // Track unique visitors
      if (userId) {
        const uniqueKey = `analytics:event:${eventId}:unique_visitors:${today}`;
        await redis.sAdd(uniqueKey, userId);
        await redis.expire(uniqueKey, 24 * 60 * 60); // 24 hours
      } else {
        // Use IP + User Agent for anonymous tracking
        const visitorKey = `analytics:event:${eventId}:anonymous_visitors:${today}`;
        const visitorHash = `${ipAddress}:${userAgent}`;
        await redis.sAdd(visitorKey, visitorHash);
        await redis.expire(visitorKey, 24 * 60 * 60); // 24 hours
      }

      // Store detailed view data for real-time analytics
      const viewData = {
        eventId,
        userId,
        ipAddress,
        userAgent,
        timestamp: new Date().toISOString()
      };

      await redis.lPush(`analytics:event:${eventId}:views`, JSON.stringify(viewData));
      await redis.lTrim(`analytics:event:${eventId}:views`, 0, 999); // Keep last 1000 views

    } catch (error) {
      logger.error('Error tracking event view:', error);
    }
  }
}

module.exports = new AnalyticsJobs();