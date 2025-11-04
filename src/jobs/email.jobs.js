// src/jobs/email.jobs.js
const cron = require('node-cron');
const db = require('../config/database');
const emailService = require('../services/email.service');
const notificationService = require('../services/notification.service');
const logger = require('../utils/logger');

class EmailJobs {
  constructor() {
    this.setupJobs();
  }

  setupJobs() {
    // Send scheduled notifications every minute
    cron.schedule('* * * * *', this.sendScheduledNotifications.bind(this));

    // Send event reminders every hour
    cron.schedule('0 * * * *', this.sendEventReminders.bind(this));

    // Send daily digests at 8 AM
    cron.schedule('0 8 * * *', this.sendDailyDigests.bind(this));

    // Clean up old notifications at 2 AM
    cron.schedule('0 2 * * *', this.cleanupOldNotifications.bind(this));

    logger.info('Email jobs scheduled');
  }

  async sendScheduledNotifications() {
    try {
      const now = new Date();
      
      const scheduledNotifications = await db.client.notification.findMany({
        where: {
          scheduledAt: {
            lte: now
          },
          isSent: false,
          sentAt: null
        },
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

      for (const notification of scheduledNotifications) {
        try {
          await notificationService.sendEmailNotification(notification);
          logger.info(`Sent scheduled notification: ${notification.id}`);
        } catch (error) {
          logger.error(`Failed to send scheduled notification ${notification.id}:`, error);
        }
      }
    } catch (error) {
      logger.error('Error in sendScheduledNotifications job:', error);
    }
  }

  async sendEventReminders() {
    try {
      const twentyFourHoursFromNow = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const oneHourFromNow = new Date(Date.now() + 60 * 60 * 1000);

      // Find events starting in the next 24 hours
      const upcomingEvents = await db.client.event.findMany({
        where: {
          startDate: {
            gte: oneHourFromNow,
            lte: twentyFourHoursFromNow
          },
          status: 'PUBLISHED'
        },
        include: {
          bookings: {
            include: {
              attendee: {
                select: {
                  id: true,
                  email: true,
                  firstName: true,
                  lastName: true
                }
              }
            }
          }
        }
      });

      for (const event of upcomingEvents) {
        const hoursUntilEvent = Math.floor((event.startDate - new Date()) / (1000 * 60 * 60));
        
        for (const booking of event.bookings) {
          try {
            await emailService.sendTemplate({
              to: booking.attendee.email,
              subject: `Reminder: ${event.title} starts in ${hoursUntilEvent} hours`,
              template: 'event_reminder',
              data: {
                name: `${booking.attendee.firstName} ${booking.attendee.lastName}`,
                eventTitle: event.title,
                eventDate: event.startDate,
                eventVenue: event.venue,
                hoursUntilEvent,
                actionUrl: `/events/${event.id}`
              }
            });

            logger.info(`Sent event reminder for ${event.title} to ${booking.attendee.email}`);
          } catch (error) {
            logger.error(`Failed to send event reminder to ${booking.attendee.email}:`, error);
          }
        }
      }
    } catch (error) {
      logger.error('Error in sendEventReminders job:', error);
    }
  }

  async sendDailyDigests() {
    try {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      
      // Get users with activity in the past day
      const activeUsers = await db.client.user.findMany({
        where: {
          lastActiveAt: {
            gte: yesterday
          },
          notifications: {
            some: {
              channel: 'EMAIL'
            }
          }
        },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true
        }
      });

      for (const user of activeUsers) {
        try {
          // Get user's daily summary
          const summary = await this.getUserDailySummary(user.id, yesterday);
          
          if (summary.hasActivity) {
            await emailService.sendTemplate({
              to: user.email,
              subject: 'Your Daily EventHub Digest',
              template: 'daily_digest',
              data: {
                name: `${user.firstName} ${user.lastName}`,
                summary,
                actionUrl: '/dashboard'
              }
            });

            logger.info(`Sent daily digest to ${user.email}`);
          }
        } catch (error) {
          logger.error(`Failed to send daily digest to ${user.email}:`, error);
        }
      }
    } catch (error) {
      logger.error('Error in sendDailyDigests job:', error);
    }
  }

  async getUserDailySummary(userId, since) {
    const [
      newEvents,
      newConnections,
      upcomingSessions,
      unreadNotifications
    ] = await Promise.all([
      // Count new events in user's interested categories
      db.client.event.count({
        where: {
          createdAt: { gte: since },
          status: 'PUBLISHED'
        }
      }),

      // Count new connection requests
      db.client.connection.count({
        where: {
          receiverId: userId,
          status: 'PENDING',
          createdAt: { gte: since }
        }
      }),

      // Get upcoming sessions
      db.client.session.findMany({
        where: {
          startTime: {
            gte: new Date(),
            lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // Next 7 days
          },
          attendees: {
            some: {
              attendeeId: userId
            }
          }
        },
        take: 5,
        orderBy: { startTime: 'asc' }
      }),

      // Count unread notifications
      db.client.notification.count({
        where: {
          userId,
          isRead: false,
          createdAt: { gte: since }
        }
      })
    ]);

    return {
      hasActivity: newEvents > 0 || newConnections > 0 || upcomingSessions.length > 0 || unreadNotifications > 0,
      newEvents,
      newConnections,
      upcomingSessions: upcomingSessions.length,
      unreadNotifications,
      upcomingSessionsList: upcomingSessions
    };
  }

  async cleanupOldNotifications() {
    try {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      
      const result = await db.client.notification.deleteMany({
        where: {
          createdAt: {
            lt: thirtyDaysAgo
          },
          isRead: true
        }
      });

      logger.info(`Cleaned up ${result.count} old notifications`);
    } catch (error) {
      logger.error('Error in cleanupOldNotifications job:', error);
    }
  }
}

module.exports = new EmailJobs();