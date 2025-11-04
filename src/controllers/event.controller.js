// src/controllers/event.controller.js
const BaseController = require('./base.controller');
const eventService = require('../services/event.service');
const validation = require('../middleware/validation');
const cache = require('../middleware/cache');

class EventController extends BaseController {
  constructor() {
    super(eventService);
  }

  createEvent = this.handleAsync(async (req, res) => {
    const eventData = {
      ...req.body,
      organizerId: req.user.id
    };

    const event = await this.service.createEvent(eventData, req.user.id);
    
    this.created(res, event, 'Event created successfully');
  });

  getEvent = this.handleAsync(async (req, res) => {
    const { id } = req.params;
    const event = await this.service.getEventWithDetails(id);

    if (!event) {
      return this.notFound(res, 'Event not found');
    }

    this.success(res, event);
  });

  getEvents = [
    cache.cacheWithTags(300, ['events']),
    this.handleAsync(async (req, res) => {
      const { query, page, limit, ...filters } = req.query;
      
      const result = await this.service.searchEvents(query || '', filters, {
        page: parseInt(page),
        limit: parseInt(limit)
      });

      this.success(res, result);
    })
  ];

  updateEvent = [
    cache.clearCacheByTags(['events']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      
      // Verify event ownership
      const event = await this.service.findById(id);
      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to update this event');
      }

      const updatedEvent = await this.service.update(id, req.body, {
        include: {
          organizer: true,
          tickets: true
        }
      });

      this.success(res, updatedEvent, 'Event updated successfully');
    })
  ];

  publishEvent = [
    cache.clearCacheByTags(['events']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      
      const event = await this.service.findById(id);
      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to publish this event');
      }

      const publishedEvent = await this.service.publishEvent(id);
      this.success(res, publishedEvent, 'Event published successfully');
    })
  ];
    getEventSessions = this.handleAsync(async (req, res) => {
    const { id } = req.params;

    const event = await this.service.findById(id);
    if (!event) {
      return this.notFound(res, 'Event not found');
    }

    const sessions = await this.service.getEventSessions(id);
    this.success(res, sessions);
  });

  createSession = this.handleAsync(async (req, res) => {
    const { id } = req.params;

    const event = await this.service.findById(id);
    if (!event) {
      return this.notFound(res, 'Event not found');
    }

    if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN' && req.user.role !== 'SPEAKER') {
      return this.forbidden(res, 'Not authorized to create sessions for this event');
    }

    const sessionData = {
      ...req.body,
      eventId: id,
      createdBy: req.user.id
    };

    const session = await this.service.createSession(sessionData);
    this.created(res, session, 'Session created successfully');
  });
  getEventTickets = this.handleAsync(async (req, res) => {
  const { id } = req.params;
  const event = await this.service.findById(id);
  if (!event) return this.notFound(res, 'Event not found');

  // Placeholder: Replace with actual ticket service call later
  this.success(res, [], 'Tickets fetched successfully (placeholder)');
});

createTicket = this.handleAsync(async (req, res) => {
  const { id } = req.params;
  const event = await this.service.findById(id);
  if (!event) return this.notFound(res, 'Event not found');

  // Placeholder: Replace with actual logic
  this.created(res, {}, 'Ticket created successfully (placeholder)');
});


  getEventAnalytics = this.handleAsync(async (req, res) => {
    const { id } = req.params;
    const { period = '30d' } = req.query;

    const event = await this.service.findById(id);
    if (!event) {
      return this.notFound(res, 'Event not found');
    }

    if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
      return this.forbidden(res, 'Not authorized to view analytics for this event');
    }

    const analytics = await this.service.getEventAnalytics(id, period);
    this.success(res, analytics);
  });

  getFeaturedEvents = [
    cache.cache(900), // 15 minutes cache
    this.handleAsync(async (req, res) => {
      const { limit = 10 } = req.query;
      const events = await this.service.getFeaturedEvents(parseInt(limit));
      this.success(res, events);
    })
  ];
}

module.exports = new EventController();