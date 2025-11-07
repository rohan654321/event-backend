const bookingService = require('../../services/booking.service');
const eventService = require('../../services/event.service');
const { AuthenticationError, ForbiddenError, UserInputError } = require('apollo-server-express');

const bookingResolvers = {
  Query: {
    bookings: async (_, { filter = {}, pagination = {} }, context) => {
      context.requireAuth();
      context.requireRole(['ADMIN']);

      const { status, eventId, attendeeId } = filter;
      const { page = 1, limit = 20 } = pagination;

      const where = {};
      if (status) where.status = status;
      if (eventId) where.ticket = { eventId };
      if (attendeeId) where.attendeeId = attendeeId;

      const result = await bookingService.findMany(where, {
        page,
        limit,
        include: {
          ticket: {
            include: {
              event: true
            }
          },
          attendee: true,
          attendees: true
        }
      });

      return {
        data: result.data,
        pagination: result.pagination
      };
    },

    booking: async (_, { id }, context) => {
      context.requireAuth();

      const booking = await bookingService.findById(id, {
        include: {
          ticket: {
            include: {
              event: true
            }
          },
          attendees: true,
          payments: true
        }
      });

      if (!booking) {
        throw new UserInputError('Booking not found');
      }

      if (booking.attendeeId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to view this booking');
      }

      return booking;
    },

    myBookings: async (_, { filter = {}, pagination = {} }, context) => {
      context.requireAuth();
      context.requireRole(['ATTENDEE']);

      const { status } = filter;
      const { page = 1, limit = 20 } = pagination;

      const result = await bookingService.getUserBookings(context.user.id, {
        page,
        limit,
        status
      });

      return {
        data: result.data,
        pagination: result.pagination
      };
    },

    eventBookings: async (_, { eventId, pagination = {} }, context) => {
      context.requireAuth();
      context.requireRole(['ORGANIZER', 'ADMIN']);

      const { page = 1, limit = 50 } = pagination;

      // Verify event ownership
      const event = await eventService.findById(eventId);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      if (event.organizerId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to view bookings for this event');
      }

      const result = await bookingService.getEventBookings(eventId, {
        page,
        limit
      });

      return {
        data: result.data,
        pagination: result.pagination
      };
    }
  },

  Mutation: {
    createBooking: async (_, { input }, context) => {
      context.requireAuth();
      context.requireRole(['ATTENDEE']);

      return await bookingService.createBooking(input, context.user.id);
    },

    confirmBooking: async (_, { id, payment }, context) => {
      context.requireAuth();

      const booking = await bookingService.findById(id);
      if (!booking) {
        throw new UserInputError('Booking not found');
      }

      if (booking.attendeeId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to confirm this booking');
      }

      return await bookingService.confirmBooking(id, payment);
    },

    cancelBooking: async (_, { id, reason }, context) => {
      context.requireAuth();

      const booking = await bookingService.findById(id);
      if (!booking) {
        throw new UserInputError('Booking not found');
      }

      if (booking.attendeeId !== context.user.id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to cancel this booking');
      }

      return await bookingService.cancelBooking(id, reason);
    },

    checkInBooking: async (_, { id, attendeeEmail }, context) => {
      context.requireAuth();
      context.requireRole(['ORGANIZER', 'ADMIN', 'VOLUNTEER']);

      const booking = await bookingService.findById(id);
      if (!booking) {
        throw new UserInputError('Booking not found');
      }

      // Verify event access
      const event = await eventService.findById(booking.ticket.eventId);
      if (!event) {
        throw new UserInputError('Event not found');
      }

      if (event.organizerId !== context.user.id && context.user.role !== 'ADMIN' && context.user.role !== 'VOLUNTEER') {
        throw new ForbiddenError('Not authorized to check in for this event');
      }

      return await bookingService.checkInBooking(id, attendeeEmail);
    }
  },

  Booking: {
    ticket: (parent, _, context) => {
      if (parent.ticket) return parent.ticket;
      return context.loaders.ticket.load(parent.ticketId);
    },

    attendee: (parent, _, context) => {
      if (parent.attendee) return parent.attendee;
      return context.loaders.user.load(parent.attendeeId);
    },

    attendees: (parent, _, context) => {
      if (parent.attendees) return parent.attendees;
      return context.loaders.bookingAttendees.load(parent.id);
    },

    payments: (parent, _, context) => {
      if (parent.payments) return parent.payments;
      return context.loaders.paymentsByBooking.load(parent.id);
    }
  },

  BookingAttendee: {
    booking: (parent, _, context) => {
      if (parent.booking) return parent.booking;
      return context.loaders.booking.load(parent.bookingId);
    }
  }
};

module.exports = bookingResolvers;