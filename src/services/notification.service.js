// src/services/notification.service.js
const BaseService = require('./base.service');
const db = require('../config/database');
const redis = require('../config/redis');
const kafka = require('../config/kafka');
const emailService = require('./email.service');
const logger = require('../utils/logger');

class NotificationService extends BaseService {
  constructor() {
    super('Notification');
  }

  async createNotification(notificationData) {
    const notification = await this.create(notificationData);

    // Send real-time notification via WebSocket if user is online
    await this.sendRealTimeNotification(notification);

    // Send via other channels if configured
    if (notification.channel === 'EMAIL' || notification.channel === 'ALL') {
      await this.sendEmailNotification(notification);
    }

    if (notification.channel === 'SMS' || notification.channel === 'ALL') {
      await this.sendSMSNotification(notification);
    }

    return notification;
  }

  async sendRealTimeNotification(notification) {
    try {
      // Check if user is online (you might use Redis for tracking online users)
      const isOnline = await redis.get(`user:online:${notification.userId}`);
      
      if (isOnline) {
        // Send via WebSocket (implement your WebSocket logic here)
        await kafka.sendMessage('notification.realtime', {
          userId: notification.userId,
          notification: {
            id: notification.id,
            title: notification.title,
            message: notification.message,
            type: notification.type,
            actionUrl: notification.actionUrl
          }
        });
      }
    } catch (error) {
      logger.error('Error sending real-time notification:', error);
    }
  }

  async sendEmailNotification(notification) {
    try {
      const user = await db.client.user.findUnique({
        where: { id: notification.userId },
        select: { email: true, firstName: true, lastName: true }
      });

      if (!user) return;

      await emailService.sendTemplate({
        to: user.email,
        subject: notification.title,
        template: 'notification',
        data: {
          name: `${user.firstName} ${user.lastName}`,
          title: notification.title,
          message: notification.message,
          actionUrl: notification.actionUrl,
          actionLabel: notification.actionLabel
        }
      });

      await this.update(notification.id, {
        isSent: true,
        sentAt: new Date()
      });
    } catch (error) {
      logger.error('Error sending email notification:', error);
    }
  }

  async sendSMSNotification(notification) {
    // Implement SMS notification logic
    // This could integrate with services like Twilio
    logger.info('SMS notification would be sent:', {
      userId: notification.userId,
      title: notification.title
    });
  }

  async createBulkNotifications(notificationsData) {
    const notifications = await db.client.notification.createMany({
      data: notificationsData
    });

    // Process notifications in background
    notificationsData.forEach(notification => {
      kafka.sendMessage('notification.process', notification);
    });

    return notifications;
  }

  async getUserNotifications(userId, options = {}) {
    const { page = 1, limit = 20, isRead, type } = options;
    
    const where = { userId };
    if (isRead !== undefined) where.isRead = isRead;
    if (type) where.type = type;

    return await this.findMany(where, {
      page,
      limit,
      sort: 'createdAt',
      order: 'desc'
    });
  }

  async markAsRead(notificationId, userId) {
    const notification = await this.findById(notificationId);
    
    if (!notification || notification.userId !== userId) {
      throw new Error('Notification not found');
    }

    return await this.update(notificationId, {
      isRead: true
    });
  }

  async markAllAsRead(userId) {
    await db.client.notification.updateMany({
      where: { 
        userId,
        isRead: false
      },
      data: { isRead: true }
    });

    return { success: true, message: 'All notifications marked as read' };
  }

  async getUnreadCount(userId) {
    const count = await db.client.notification.count({
      where: {
        userId,
        isRead: false
      }
    });

    return { count };
  }

  async scheduleNotification(notificationData, scheduleAt) {
    const notification = await this.create({
      ...notificationData,
      scheduledAt: scheduleAt,
      isSent: false
    });

    // Schedule the notification for later processing
    await kafka.sendMessage('notification.scheduled', {
      notificationId: notification.id,
      scheduleAt: scheduleAt.toISOString()
    });

    return notification;
  }

  async sendEventNotification(eventId, notificationTemplate, filters = {}) {
    const event = await db.client.event.findUnique({
      where: { id: eventId },
      include: {
        bookings: {
          include: {
            attendee: true
          }
        }
      }
    });

    if (!event) {
      throw new Error('Event not found');
    }

    const notifications = event.bookings
      .filter(booking => this.applyFilters(booking, filters))
      .map(booking => ({
        userId: booking.attendeeId,
        title: this.compileTemplate(notificationTemplate.title, { event, booking }),
        message: this.compileTemplate(notificationTemplate.message, { event, booking }),
        type: 'EVENT',
        category: 'EVENT_UPDATE',
        actionUrl: `/events/${eventId}`,
        channel: 'ALL'
      }));

    if (notifications.length > 0) {
      await this.createBulkNotifications(notifications);
    }

    return {
      sent: notifications.length,
      event: event.title
    };
  }

  applyFilters(booking, filters) {
    // Implement filtering logic based on booking properties
    return true;
  }

  compileTemplate(template, data) {
    return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
      return data[key] || match;
    });
  }
}

module.exports = new NotificationService();