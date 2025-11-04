// src/services/user.service.js
const BaseService = require('./base.service');
const db = require('../config/database');
const redis = require('../config/redis');
const kafka = require('../config/kafka');
const logger = require('../utils/logger');
const { SecurityLog } = require('../utils/security');

class UserService extends BaseService {
  constructor() {
    super('User');
  }

  async createUser(userData) {
    return await this.create(userData);
  }

  async findByEmail(email) {
    return await db.client.user.findUnique({
      where: { email }
    });
  }

  async updateUserProfile(userId, profileData) {
    const user = await this.update(userId, profileData, {
      include: {
        attendeeProfile: true,
        exhibitorProfile: true,
        speakerProfile: true,
        organizerProfile: true
      }
    });

    // Publish profile update event
    await kafka.sendMessage('user.profile.updated', {
      userId: user.id,
      updates: Object.keys(profileData)
    });

    return user;
  }

  async updateAttendeeProfile(userId, profileData) {
    const user = await db.client.user.update({
      where: { id: userId },
      data: {
        attendeeProfile: {
          upsert: {
            create: profileData,
            update: profileData
          }
        }
      },
      include: {
        attendeeProfile: true
      }
    });

    await this.clearCache(userId);
    return user;
  }

  async getUserStats(userId) {
    const cacheKey = `user:stats:${userId}`;
    
    try {
      const cached = await redis.get(cacheKey);
      if (cached) return cached;

      const stats = await db.client.userStats.upsert({
        where: { userId },
        update: {},
        create: { userId }
      });

      await redis.set(cacheKey, stats, { EX: 600 }); // 10 minutes cache
      return stats;
    } catch (error) {
      logger.error('Error getting user stats:', error);
      throw error;
    }
  }

  async recordLogin(userId, ipAddress, userAgent, success, reason = null) {
    try {
      await db.client.loginHistory.create({
        data: {
          userId,
          ipAddress,
          userAgent,
          success,
          reason
        }
      });

      if (success) {
        await db.client.user.update({
          where: { id: userId },
          data: {
            lastLoginAt: new Date(),
            lastActiveAt: new Date()
          }
        });
      }

      await SecurityLog.create({
        userId,
        action: success ? 'LOGIN_SUCCESS' : 'LOGIN_FAILURE',
        resource: 'AUTH',
        ipAddress,
        userAgent,
        severity: success ? 'INFO' : 'WARNING',
        metadata: { reason }
      });
    } catch (error) {
      logger.error('Error recording login:', error);
    }
  }

  async searchUsers(query, options = {}) {
    const { page = 1, limit = 20, role, status } = options;
    const skip = (page - 1) * limit;

    const where = {
      AND: [
        {
          OR: [
            { firstName: { contains: query, mode: 'insensitive' } },
            { lastName: { contains: query, mode: 'insensitive' } },
            { email: { contains: query, mode: 'insensitive' } }
          ]
        },
        ...(role ? [{ role }] : []),
        ...(status ? [{ status }] : [])
      ]
    };

    return await this.findMany(where, { page, limit, include: options.include });
  }

  async deactivateUser(userId, reason) {
    const user = await this.update(userId, {
      status: 'INACTIVE',
      isActive: false
    });

    await SecurityLog.create({
      userId,
      action: 'USER_DEACTIVATED',
      resource: 'USER',
      severity: 'INFO',
      metadata: { reason }
    });

    await kafka.sendMessage('user.deactivated', {
      userId,
      reason
    });

    return user;
  }
}

module.exports = new UserService();