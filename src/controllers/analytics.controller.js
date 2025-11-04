// src/controllers/analytics.controller.js
const BaseController = require('./base.controller');
const analyticsService = require('../services/analytics.service');
const eventService = require('../services/event.service');
const auth = require('../middleware/auth');
const cache = require('../middleware/cache');
const logger = require('../utils/logger');

class AnalyticsController extends BaseController {
  constructor() {
    super(analyticsService);
  }

  getEventAnalytics = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { eventId } = req.params;
      const { period = '30d' } = req.query;

      const event = await eventService.findById(eventId);
      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view analytics for this event');
      }

      const analytics = await this.service.getEventAnalytics(eventId, period);
      this.success(res, analytics);
    })
  ];

  getPlatformAnalytics = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    cache.cache(900), // 15 minutes cache
    this.handleAsync(async (req, res) => {
      const { period = '30d' } = req.query;

      const analytics = await this.service.getPlatformAnalytics(period);
      this.success(res, analytics);
    })
  ];

  getUserEngagement = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { userId } = req.params;

      if (req.user.id !== userId && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view this user engagement');
      }

      const engagement = await this.service.getUserEngagement(userId);
      this.success(res, engagement);
    })
  ];

  trackEvent = [
    auth.optionalAuth,
    this.handleAsync(async (req, res) => {
      const { event, properties } = req.body;
      const userId = req.user?.id;

      await this.service.trackEvent(event, properties, userId, {
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      this.success(res, null, 'Event tracked successfully');
    })
  ];

  generateAIInsights = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN']),
    this.handleAsync(async (req, res) => {
      const { eventId } = req.params;

      const event = await eventService.findById(eventId);
      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to generate insights for this event');
      }

      const insights = await this.service.generateAIInsights(eventId);
      this.success(res, insights, 'AI insights generated successfully');
    })
  ];

  getAIInsights = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { eventId } = req.params;

      const event = await eventService.findById(eventId);
      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view insights for this event');
      }

      const insights = await db.client.aIInsight.findMany({
        where: {
          eventId,
          isActive: true
        },
        orderBy: { generatedAt: 'desc' }
      });

      this.success(res, insights);
    })
  ];

  getRealTimeMetrics = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    this.handleAsync(async (req, res) => {
      const metrics = await this.service.getRealTimeMetrics();
      this.success(res, metrics);
    })
  ];

  exportAnalytics = [
    auth.authenticate,
    auth.authorize(['ADMIN', 'ORGANIZER']),
    this.handleAsync(async (req, res) => {
      const { eventId, format = 'csv', period = '30d' } = req.query;

      let data;
      if (eventId) {
        const event = await eventService.findById(eventId);
        if (!event) {
          return this.notFound(res, 'Event not found');
        }

        if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
          return this.forbidden(res, 'Not authorized to export analytics for this event');
        }

        data = await this.service.getEventAnalytics(eventId, period);
      } else {
        if (req.user.role !== 'ADMIN') {
          return this.forbidden(res, 'Not authorized to export platform analytics');
        }
        data = await this.service.getPlatformAnalytics(period);
      }

      const exportData = this.formatExportData(data, format);
      
      res.setHeader('Content-Type', this.getContentType(format));
      res.setHeader('Content-Disposition', `attachment; filename=analytics-${eventId || 'platform'}-${new Date().toISOString().split('T')[0]}.${format}`);
      res.send(exportData);
    })
  ];

  formatExportData(data, format) {
    if (format === 'csv') {
      return this.convertToCSV(data);
    } else if (format === 'json') {
      return JSON.stringify(data, null, 2);
    }
    return data;
  }

  convertToCSV(data) {
    // Implement CSV conversion logic
    return 'CSV data would be generated here';
  }

  getContentType(format) {
    const types = {
      csv: 'text/csv',
      json: 'application/json'
    };
    return types[format] || 'text/plain';
  }
}

module.exports = new AnalyticsController();