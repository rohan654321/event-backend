// src/services/cache.service.js
const redis = require('../config/redis');
const logger = require('../utils/logger');

class CacheService {
  // User caching
  async cacheUser(user) {
    const key = `user:${user.id}`;
    await redis.set(key, user, { EX: 3600 }); // 1 hour
  }

  async getUser(userId) {
    return await redis.get(`user:${userId}`);
  }

  async invalidateUser(userId) {
    await redis.del(`user:${userId}`);
    // Also invalidate related caches
    const pattern = `*user:${userId}*`;
    const keys = await redis.keys(pattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  }

  // Event caching
  async cacheEvent(event) {
    const key = `event:${event.id}`;
    await redis.set(key, event, { EX: 1800 }); // 30 minutes
  }

  async getEvent(eventId) {
    return await redis.get(`event:${eventId}`);
  }

  async invalidateEvent(eventId) {
    await redis.del(`event:${eventId}`);
    await redis.del('events:featured');
    await redis.del('events:list:*');
  }

  // Session caching
  async cacheSession(session) {
    const key = `session:${session.id}`;
    await redis.set(key, session, { EX: 1800 }); // 30 minutes
  }

  async getSession(sessionId) {
    return await redis.get(`session:${sessionId}`);
  }

  // Booking caching
  async cacheBooking(booking) {
    const key = `booking:${booking.id}`;
    await redis.set(key, booking, { EX: 1800 }); // 30 minutes
  }

  // Rate limiting
  async checkRateLimit(key, windowMs, maxRequests) {
    return await redis.rateLimit(key, windowMs, maxRequests);
  }

  // Distributed lock
  async acquireLock(lockKey, ttl = 10000) {
    const lockValue = Date.now().toString();
    const acquired = await redis.set(lockKey, lockValue, {
      EX: ttl / 1000,
      NX: true
    });
    return acquired ? lockValue : false;
  }

  async releaseLock(lockKey, lockValue) {
    const currentValue = await redis.get(lockKey);
    if (currentValue === lockValue) {
      await redis.del(lockKey);
      return true;
    }
    return false;
  }

  // Cache statistics
  async getCacheStats() {
    const info = await redis.info();
    const keys = await redis.keys('*');
    
    return {
      totalKeys: keys.length,
      memoryUsage: info.memory,
      connectedClients: info.connected_clients
    };
  }

  // Cache warming
  async warmCache() {
    logger.info('Starting cache warming...');
    
    // Warm featured events cache
    try {
      const featuredEvents = await db.client.event.findMany({
        where: {
          isFeatured: true,
          status: 'PUBLISHED',
          startDate: { gte: new Date() }
        },
        take: 10,
        orderBy: { startDate: 'asc' }
      });

      await redis.set('events:featured', featuredEvents, { EX: 900 });
      logger.info('Featured events cache warmed');
    } catch (error) {
      logger.error('Error warming featured events cache:', error);
    }

    // Add more cache warming logic as needed
  }

  // Cache cleanup
  async cleanupExpired() {
    // Redis automatically handles TTL-based expiration
    // This method can be used for manual cleanup if needed
    logger.info('Cache cleanup completed');
  }
}

module.exports = new CacheService();