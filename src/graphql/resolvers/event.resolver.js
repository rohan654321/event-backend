// src/graphql/resolvers/event.resolver.js
const eventService = require('../../services/event.service');
const bookingService = require('../../services/booking.service');
const sessionService = require('../../services/session.service');
const { AuthenticationError, ForbiddenError, UserInputError } = require('apollo-server-express');

const eventResolvers = {
  Query: {
    events: async (_, { filter = {}, pagination = {} }, context) => {
      context.optionalAuth();

      const { 
        status, 
        city, 
        country, 
        startDate, 
        endDate, 
        isVirtual, 
        isFeatured,
        categories,
        search 
      } = filter;

      const { page = 1, limit = 20 } = pagination;

      return await eventService.searchEvents(search || '', {
        status,
        city,
        country,
        startDate,
        endDate,
        isVirtual,
        isFeatured,
        categories
      }, {
        page,
        limit
      });
    },

    event: async (_, { id }, context) => {
      context.optionalAuth();

      const event = await eventService.getEventWithDetails(id);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      return event;
    },

    eventBySlug: async (_, { slug }, context) => {
      context.optionalAuth();

      const event = await eventService.getEventBySlug(slug);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      return event;
    },

    featuredEvents: async (_, { limit = 10 }, context) => {
      context.optionalAuth();

      return await eventService.getFeaturedEvents(limit);
    },

    myEvents: async (_, { pagination = {} }, context) => {
      context.requireAuth();
      context.requireRole(['ORGANIZER', 'ADMIN']);

      const { page = 1, limit = 20 } = pagination;

      return await eventService.findMany(
        { organizerId: context.user.id },
        { page, limit, include: { tickets: true, sessions: true } }
      );
    }
  },

  Mutation: {
    createEvent: async (_, { input }, context) => {
      context.requireAuth();
      context.requireRole(['ORGANIZER', 'ADMIN']);

      return await eventService.createEvent(input, context.user.id);
    },

    updateEvent: async (_, { id, input }, context) => {
      context.requireAuth();

      // Verify event ownership
      const event = await eventService.findById(id);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      if (event.organizerId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to update this event');
      }

      return await eventService.update(id, input, {
        include: {
          organizer: true,
          tickets: true
        }
      });
    },

    publishEvent: async (_, { id }, context) => {
      context.requireAuth();

      const event = await eventService.findById(id);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      if (event.organizerId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to publish this event');
      }

      return await eventService.publishEvent(id);
    },

    cancelEvent: async (_, { id, reason }, context) => {
      context.requireAuth();

      const event = await eventService.findById(id);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      if (event.organizerId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to cancel this event');
      }

      return await eventService.update(id, {
        status: 'CANCELLED',
        metadata: {
          ...event.metadata,
          cancellationReason: reason,
          cancelledAt: new Date().toISOString(),
          cancelledBy: context.user.id
        }
      }, {
        include: {
          organizer: true,
          tickets: true
        }
      });
    }
  },

  Event: {
    organizer: (parent, _, context) => {
      // If organizer is already loaded, return it
      if (parent.organizer) return parent.organizer;

      // Otherwise, fetch it
      return context.loaders.user.load(parent.organizerId);
    },

    tickets: (parent, _, context) => {
      if (parent.tickets) return parent.tickets;
      
      return context.loaders.ticketsByEvent.load(parent.id);
    },

    sessions: (parent, _, context) => {
      if (parent.sessions) return parent.sessions;
      
      return context.loaders.sessionsByEvent.load(parent.id);
    },

    isLive: (parent) => {
      const now = new Date();
      return parent.status === 'LIVE' || 
        (parent.startDate <= now && parent.endDate >= now && parent.status === 'PUBLISHED');
    },

    isPast: (parent) => {
      return new Date(parent.endDate) < new Date();
    },

    availableTickets: async (parent, _, context) => {
      if (parent.tickets) {
        return parent.tickets.reduce((sum, ticket) => sum + (ticket.quantity - ticket.sold), 0);
      }

      const tickets = await context.loaders.ticketsByEvent.load(parent.id);
      return tickets.reduce((sum, ticket) => sum + (ticket.quantity - ticket.sold), 0);
    },

    totalRevenue: async (parent, _, context) => {
      // This would typically be calculated from payments
      // For now, return a placeholder or implement proper calculation
      return 0;
    },

    attendeeCount: async (parent, _, context) => {
      const bookings = await context.loaders.bookingsByEvent.load(parent.id);
      return bookings.reduce((sum, booking) => sum + booking.quantity, 0);
    }
  },

  Ticket: {
    event: (parent, _, context) => {
      if (parent.event) return parent.event;
      return context.loaders.event.load(parent.eventId);
    },

    available: (parent) => {
      return parent.quantity - parent.sold;
    },

    isOnSale: (parent) => {
      const now = new Date();
      const startSale = parent.startSale ? new Date(parent.startSale) : null;
      const endSale = parent.endSale ? new Date(parent.endSale) : null;

      if (startSale && now < startSale) return false;
      if (endSale && now > endSale) return false;
      
      return parent.status === 'AVAILABLE' || parent.status === 'LIMITED';
    }
  }
};

module.exports = eventResolvers;