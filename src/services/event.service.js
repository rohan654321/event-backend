// src/services/event.service.js
const BaseService = require('./base.service');
const db = require('../config/database');
const redis = require('../config/redis');
const kafka = require('../config/kafka');
const logger = require('../utils/logger');

class EventService extends BaseService {
  constructor() {
    super('Event');
  }

  async createEvent(eventData, organizerId) {
    const event = await this.create({
      ...eventData,
      organizerId,
      slug: await this.generateSlug(eventData.title)
    }, {
      include: {
        organizer: true,
        tickets: true
      }
    });

    await kafka.sendMessage('event.created', {
      eventId: event.id,
      organizerId,
      title: event.title
    });

    return event;
  }

  async generateSlug(title) {
    let slug = title
      .toLowerCase()
      .replace(/[^a-z0-9 -]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

    let uniqueSlug = slug;
    let counter = 1;

    while (await this.slugExists(uniqueSlug)) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }

    return uniqueSlug;
  }

  async slugExists(slug) {
    const event = await db.client.event.findUnique({
      where: { slug }
    });
    return !!event;
  }

  async publishEvent(eventId) {
    const event = await this.update(eventId, {
      status: 'PUBLISHED',
      publishedAt: new Date()
    }, {
      include: {
        organizer: true,
        tickets: true
      }
    });

    await kafka.sendMessage('event.published', {
      eventId,
      title: event.title,
      startDate: event.startDate
    });

    return event;
  }

  async getEventWithDetails(eventId) {
    return await this.findById(eventId, {
      include: {
        organizer: {
          include: {
            organizerProfile: true
          }
        },
        tickets: true,
        sessions: {
          include: {
            speaker: {
              include: {
                speakerProfile: true
              }
            }
          }
        },
        booths: {
          include: {
            exhibitor: {
              include: {
                exhibitorProfile: true
              }
            }
          }
        },
        sponsors: true
      },
      useCache: true,
      cacheTtl: 300 // 5 minutes
    });
  }

  async searchEvents(query, filters = {}, options = {}) {
    const { page = 1, limit = 20 } = options;
    const { 
      status, 
      city, 
      country, 
      startDate, 
      endDate, 
      isVirtual,
      categories 
    } = filters;

    const where = {
      AND: [
        {
          OR: [
            { title: { contains: query, mode: 'insensitive' } },
            { description: { contains: query, mode: 'insensitive' } },
            { venue: { contains: query, mode: 'insensitive' } }
          ]
        },
        ...(status ? [{ status }] : []),
        ...(city ? [{ city: { contains: city, mode: 'insensitive' } }] : []),
        ...(country ? [{ country: { contains: country, mode: 'insensitive' } }] : []),
        ...(startDate ? [{ startDate: { gte: new Date(startDate) } }] : []),
        ...(endDate ? [{ endDate: { lte: new Date(endDate) } }] : []),
        ...(isVirtual !== undefined ? [{ isVirtual }] : []),
        ...(categories && categories.length > 0 ? [
          { categories: { hasSome: categories } }
        ] : [])
      ]
    };

    return await this.findMany(where, {
      page,
      limit,
      include: {
        organizer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            organizerProfile: true
          }
        },
        tickets: {
          where: {
            status: { in: ['AVAILABLE', 'LIMITED'] }
          }
        },
        _count: {
          select: {
            sessions: true,
            bookings: true
          }
        }
      }
    });
  }

  async getFeaturedEvents(limit = 10) {
    const cacheKey = 'events:featured';
    
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return cached;

      const events = await db.client.event.findMany({
        where: {
          isFeatured: true,
          status: { in: ['PUBLISHED', 'LIVE'] },
          startDate: { gte: new Date() }
        },
        include: {
          organizer: {
            select: {
              firstName: true,
              lastName: true
            }
          },
          tickets: {
            where: {
              status: { in: ['AVAILABLE', 'LIMITED'] }
            }
          },
          _count: {
            select: {
              bookings: true
            }
          }
        },
        orderBy: { startDate: 'asc' },
        take: limit
      });

      await redis.set(cacheKey, events, { EX: 900 }); // 15 minutes cache
      return events;
    } catch (error) {
      logger.error('Error getting featured events:', error);
      throw error;
    }
  }

  async updateEventAnalytics(eventId, data) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const analytics = await db.client.eventAnalytics.upsert({
      where: {
        eventId_date_period: {
          eventId,
          date: today,
          period: 'DAILY'
        }
      },
      update: data,
      create: {
        eventId,
        date: today,
        period: 'DAILY',
        ...data
      }
    });

    // Clear analytics cache
    await redis.del(`event:analytics:${eventId}`);

    return analytics;
  }

  async getEventAnalytics(eventId, period = '30d') {
    const cacheKey = `event:analytics:${eventId}:${period}`;
    
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return cached;

      const startDate = new Date();
      if (period === '7d') {
        startDate.setDate(startDate.getDate() - 7);
      } else if (period === '30d') {
        startDate.setDate(startDate.getDate() - 30);
      } else {
        startDate.setDate(startDate.getDate() - 90);
      }

      const analytics = await db.client.eventAnalytics.findMany({
        where: {
          eventId,
          date: { gte: startDate },
          period: 'DAILY'
        },
        orderBy: { date: 'asc' }
      });

      const summary = this.calculateAnalyticsSummary(analytics);

      const result = { data: analytics, summary };
      await redis.set(cacheKey, result, { EX: 1800 }); // 30 minutes cache

      return result;
    } catch (error) {
      logger.error('Error getting event analytics:', error);
      throw error;
    }
  }

  calculateAnalyticsSummary(analytics) {
    return analytics.reduce((summary, day) => ({
      totalPageViews: summary.totalPageViews + day.pageViews,
      totalUniqueVisitors: summary.totalUniqueVisitors + day.uniqueVisitors,
      totalRegistrations: summary.totalRegistrations + day.registrations,
      totalTicketSales: summary.totalTicketSales + day.ticketSales,
      totalRevenue: summary.totalRevenue + day.revenue
    }), {
      totalPageViews: 0,
      totalUniqueVisitors: 0,
      totalRegistrations: 0,
      totalTicketSales: 0,
      totalRevenue: 0
    });
  }
}

module.exports = new EventService();