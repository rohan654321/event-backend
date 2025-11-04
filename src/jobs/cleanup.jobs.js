// src/jobs/cleanup.jobs.js
const cron = require('node-cron');
const db = require('../config/database');
const redis = require('../config/redis');
const logger = require('../utils/logger');

class CleanupJobs {
  constructor() {
    this.setupJobs();
  }

  setupJobs() {
    // Clean up expired bookings every hour
    cron.schedule('0 * * * *', this.cleanupExpiredBookings.bind(this));

    // Clean up old security logs daily at 3 AM
    cron.schedule('0 3 * * *', this.cleanupSecurityLogs.bind(this));

    // Clean up cache weekly on Sunday at 4 AM
    cron.schedule('0 4 * * 0', this.cleanupCache.bind(this));

    // Update user stats daily at 5 AM
    cron.schedule('0 5 * * *', this.updateUserStats.bind(this));

    logger.info('Cleanup jobs scheduled');
  }

  async cleanupExpiredBookings() {
    try {
      const expiredBookings = await db.client.booking.findMany({
        where: {
          status: 'PENDING',
          expiresAt: {
            lt: new Date()
          }
        },
        include: {
          ticket: true
        }
      });

      for (const booking of expiredBookings) {
        await db.client.$transaction(async (tx) => {
          // Update booking status
          await tx.booking.update({
            where: { id: booking.id },
            data: { status: 'EXPIRED' }
          });

          // Restore ticket availability
          await tx.ticket.update({
            where: { id: booking.ticketId },
            data: {
              sold: { decrement: booking.quantity },
              reserved: { decrement: booking.quantity }
            }
          });

          // Notify next in waitlist if any
          await this.notifyWaitlist(booking.ticketId, tx);
        });

        logger.info(`Expired booking ${booking.id} and restored ${booking.quantity} tickets`);
      }

      if (expiredBookings.length > 0) {
        logger.info(`Cleaned up ${expiredBookings.length} expired bookings`);
      }
    } catch (error) {
      logger.error('Error in cleanupExpiredBookings job:', error);
    }
  }

  async notifyWaitlist(ticketId, tx) {
    const waitlistEntry = await tx.waitlistEntry.findFirst({
      where: {
        ticketId,
        notified: false
      },
      orderBy: { position: 'asc' },
      include: {
        user: {
          select: {
            email: true,
            firstName: true,
            lastName: true
          }
        }
      }
    });

    if (waitlistEntry) {
      // Send notification to waitlisted user
      await tx.waitlistEntry.update({
        where: { id: waitlistEntry.id },
        data: { notified: true, notifiedAt: new Date() }
      });

      // You would typically send an email here
      logger.info(`Notified waitlisted user ${waitlistEntry.user.email} for ticket ${ticketId}`);
    }
  }

  async cleanupSecurityLogs() {
    try {
      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      
      const result = await db.client.securityLog.deleteMany({
        where: {
          createdAt: {
            lt: ninetyDaysAgo
          },
          severity: {
            in: ['INFO', 'WARNING']
          }
        }
      });

      // Keep critical logs for 1 year
      const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
      const criticalResult = await db.client.securityLog.deleteMany({
        where: {
          createdAt: {
            lt: oneYearAgo
          },
          severity: 'CRITICAL'
        }
      });

      logger.info(`Cleaned up ${result.count} security logs and ${criticalResult.count} critical logs`);
    } catch (error) {
      logger.error('Error in cleanupSecurityLogs job:', error);
    }
  }

  async cleanupCache() {
    try {
      // Get all cache keys
      const keys = await redis.keys('*');
      
      // Keep important caches, delete others
      const importantPatterns = [
        'user:*',
        'event:*',
        'session:*',
        'booking:*',
        'events:featured'
      ];

      const keysToDelete = keys.filter(key => 
        !importantPatterns.some(pattern => key.match(pattern))
      );

      if (keysToDelete.length > 0) {
        await redis.del(...keysToDelete);
        logger.info(`Cleaned up ${keysToDelete.length} cache keys`);
      }

      // Warm important caches
      await redis.warmCache();
    } catch (error) {
      logger.error('Error in cleanupCache job:', error);
    }
  }

  async updateUserStats() {
    try {
      const users = await db.client.user.findMany({
        select: { id: true }
      });

      for (const user of users) {
        try {
          await this.updateSingleUserStats(user.id);
        } catch (error) {
          logger.error(`Failed to update stats for user ${user.id}:`, error);
        }
      }

      logger.info(`Updated stats for ${users.length} users`);
    } catch (error) {
      logger.error('Error in updateUserStats job:', error);
    }
  }

  async updateSingleUserStats(userId) {
    const [
      totalEvents,
      totalConnections,
      totalAppointments,
      totalSessions,
      totalBookings,
      totalRevenue,
      avgRating
    ] = await Promise.all([
      // Total events created (for organizers)
      db.client.event.count({
        where: { organizerId: userId }
      }),

      // Total connections
      db.client.connection.count({
        where: {
          OR: [
            { requesterId: userId },
            { receiverId: userId }
          ],
          status: 'CONNECTED'
        }
      }),

      // Total appointments
      db.client.appointment.count({
        where: { attendeeId: userId }
      }),

      // Total sessions attended
      db.client._SessionAttendees.count({
        where: { attendeeId: userId }
      }),

      // Total bookings
      db.client.booking.count({
        where: { attendeeId: userId }
      }),

      // Total revenue (for organizers)
      db.client.payment.aggregate({
        where: {
          booking: {
            ticket: {
              event: {
                organizerId: userId
              }
            }
          },
          status: 'COMPLETED'
        },
        _sum: { amount: true }
      }),

      // Average rating (for speakers)
      db.client.feedback.aggregate({
        where: {
          session: {
            speakerId: userId
          }
        },
        _avg: { rating: true }
      })
    ]);

    await db.client.userStats.upsert({
      where: { userId },
      update: {
        totalEvents,
        totalConnections,
        totalAppointments,
        totalSessions,
        totalBookings,
        totalRevenue: totalRevenue._sum.amount || 0,
        avgRating: avgRating._avg.rating || 0,
        lastActive: new Date()
      },
      create: {
        userId,
        totalEvents,
        totalConnections,
        totalAppointments,
        totalSessions,
        totalBookings,
        totalRevenue: totalRevenue._sum.amount || 0,
        avgRating: avgRating._avg.rating || 0
      }
    });
  }
}

module.exports = new CleanupJobs();