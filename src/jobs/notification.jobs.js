// src/jobs/notification.jobs.js
const cron = require('node-cron');
const db = require('../config/database');
const notificationService = require('../services/notification.service');
const emailService = require('../services/email.service');
const logger = require('../utils/logger');

class NotificationJobs {
  constructor() {
    this.setupJobs();
  }

  setupJobs() {
    // Process pending notifications every minute
    cron.schedule('* * * * *', this.processPendingNotifications.bind(this));

    // Send session reminders every 30 minutes
    cron.schedule('*/30 * * * *', this.sendSessionReminders.bind(this));

    // Send event follow-ups daily at 6 PM
    cron.schedule('0 18 * * *', this.sendEventFollowUps.bind(this));

    // Clean up old notifications weekly on Sunday at 1 AM
    cron.schedule('0 1 * * 0', this.cleanupOldNotifications.bind(this));

    logger.info('Notification jobs scheduled');
  }

  async processPendingNotifications() {
    try {
      const pendingNotifications = await db.client.notification.findMany({
        where: {
          isSent: false,
          OR: [
            { scheduledAt: null },
            { scheduledAt: { lte: new Date() } }
          ]
        },
        include: {
          user: {
            select: {
              email: true,
              firstName: true,
              lastName: true,
              preferences: true
            }
          }
        },
        take: 100 // Process in batches
      });

      for (const notification of pendingNotifications) {
        try {
          await notificationService.sendRealTimeNotification(notification);

          // Send via other channels based on notification settings
          if (this.shouldSendEmail(notification)) {
            await notificationService.sendEmailNotification(notification);
          }

          if (this.shouldSendSMS(notification)) {
            await notificationService.sendSMSNotification(notification);
          }

          // Mark as sent if all channels are processed
          await db.client.notification.update({
            where: { id: notification.id },
            data: {
              isSent: true,
              sentAt: new Date()
            }
          });

          logger.info(`Processed notification: ${notification.id}`);
        } catch (error) {
          logger.error(`Failed to process notification ${notification.id}:`, error);
        }
      }

      if (pendingNotifications.length > 0) {
        logger.info(`Processed ${pendingNotifications.length} pending notifications`);
      }
    } catch (error) {
      logger.error('Error in processPendingNotifications job:', error);
    }
  }

  async sendSessionReminders() {
    try {
      const thirtyMinutesFromNow = new Date(Date.now() + 30 * 60 * 1000);
      const oneHourFromNow = new Date(Date.now() + 60 * 60 * 1000);

      // Find sessions starting in the next 30-60 minutes
      const upcomingSessions = await db.client.session.findMany({
        where: {
          startTime: {
            gte: thirtyMinutesFromNow,
            lte: oneHourFromNow
          },
          isPublished: true
        },
        include: {
          event: {
            select: {
              title: true,
              venue: true
            }
          },
          speaker: {
            select: {
              firstName: true,
              lastName: true
            }
          },
          attendees: {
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

      for (const session of upcomingSessions) {
        for (const attendance of session.attendees) {
          try {
            await notificationService.createNotification({
              userId: attendance.attendee.id,
              title: `Session Reminder: ${session.title}`,
              message: `Your session "${session.title}" starts in 30 minutes.`,
              type: 'SESSION_REMINDER',
              category: 'SESSION',
              actionUrl: `/sessions/${session.id}`,
              channel: 'ALL'
            });

            logger.info(`Sent session reminder for ${session.title} to ${attendance.attendee.email}`);
          } catch (error) {
            logger.error(`Failed to send session reminder to ${attendance.attendee.email}:`, error);
          }
        }
      }

      logger.info(`Sent session reminders for ${upcomingSessions.length} sessions`);
    } catch (error) {
      logger.error('Error in sendSessionReminders job:', error);
    }
  }

  async sendEventFollowUps() {
    try {
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      yesterday.setHours(0, 0, 0, 0);

      // Find events that ended yesterday
      const recentEvents = await db.client.event.findMany({
        where: {
          endDate: {
            gte: yesterday,
            lt: new Date(yesterday.getTime() + 24 * 60 * 60 * 1000)
          },
          status: 'COMPLETED'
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

      for (const event of recentEvents) {
        for (const booking of event.bookings) {
          try {
            // Send thank you email and feedback request
            await emailService.sendTemplate({
              to: booking.attendee.email,
              subject: `Thank you for attending ${event.title}!`,
              template: 'event_follow_up',
              data: {
                name: `${booking.attendee.firstName} ${booking.attendee.lastName}`,
                eventTitle: event.title,
                feedbackUrl: `/events/${event.id}/feedback`
              }
            });

            // Create in-app notification
            await notificationService.createNotification({
              userId: booking.attendee.id,
              title: 'Share Your Feedback',
              message: `How was your experience at ${event.title}? Share your feedback to help us improve.`,
              type: 'FEEDBACK_REQUEST',
              category: 'EVENT',
              actionUrl: `/events/${event.id}/feedback`,
              channel: 'IN_APP'
            });

            logger.info(`Sent event follow-up for ${event.title} to ${booking.attendee.email}`);
          } catch (error) {
            logger.error(`Failed to send event follow-up to ${booking.attendee.email}:`, error);
          }
        }
      }

      logger.info(`Sent event follow-ups for ${recentEvents.length} events`);
    } catch (error) {
      logger.error('Error in sendEventFollowUps job:', error);
    }
  }

  async cleanupOldNotifications() {
    try {
      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

      // Delete old read notifications
      const deletedNotifications = await db.client.notification.deleteMany({
        where: {
          isRead: true,
          createdAt: { lt: ninetyDaysAgo }
        }
      });

      // Archive very old notifications (keep for 1 year)
      const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
      const archivedNotifications = await db.client.notification.deleteMany({
        where: {
          createdAt: { lt: oneYearAgo }
        }
      });

      logger.info(`Cleaned up notifications: ${deletedNotifications.count} deleted, ${archivedNotifications.count} archived`);
    } catch (error) {
      logger.error('Error in cleanupOldNotifications job:', error);
    }
  }

  shouldSendEmail(notification) {
    return notification.channel === 'EMAIL' || 
           notification.channel === 'ALL' ||
           (notification.user?.preferences?.emailNotifications !== false);
  }

  shouldSendSMS(notification) {
    return notification.channel === 'SMS' || 
           notification.channel === 'ALL' ||
           (notification.user?.preferences?.smsNotifications === true);
  }

  async sendBulkEventNotifications(eventId, notificationTemplate, userFilters = {}) {
    try {
      const event = await db.client.event.findUnique({
        where: { id: eventId },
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

      if (!event) {
        throw new Error('Event not found');
      }

      const notifications = event.bookings
        .filter(booking => this.applyUserFilters(booking.attendee, userFilters))
        .map(booking => ({
          userId: booking.attendee.id,
          title: this.compileTemplate(notificationTemplate.title, { event, booking }),
          message: this.compileTemplate(notificationTemplate.message, { event, booking }),
          type: 'EVENT_UPDATE',
          category: 'EVENT',
          actionUrl: `/events/${eventId}`,
          channel: notificationTemplate.channel || 'ALL'
        }));

      if (notifications.length > 0) {
        await notificationService.createBulkNotifications(notifications);
      }

      return {
        sent: notifications.length,
        event: event.title
      };
    } catch (error) {
      logger.error('Error sending bulk event notifications:', error);
      throw error;
    }
  }

  applyUserFilters(user, filters) {
    // Implement user filtering logic based on user properties
    // For example: role, location, interests, etc.
    return true; // Default: send to all users
  }

  compileTemplate(template, data) {
    return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
      return data[key] || match;
    });
  }
}

module.exports = new NotificationJobs();