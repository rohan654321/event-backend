// src/graphql/context.js
const jwt = require('jsonwebtoken');
const { AuthenticationError } = require('apollo-server-express');
const DataLoader = require('dataloader');
const config = require('../config');
const db = require('../config/database');
const redis = require('../config/redis');
const logger = require('../utils/logger');

// DataLoader batch functions
const batchUsers = async (userIds) => {
  const users = await db.client.user.findMany({
    where: { id: { in: userIds } },
    include: {
      attendeeProfile: true,
      exhibitorProfile: true,
      speakerProfile: true,
      organizerProfile: true
    }
  });

  const userMap = {};
  users.forEach(user => {
    userMap[user.id] = user;
  });

  return userIds.map(id => userMap[id] || null);
};

const batchEvents = async (eventIds) => {
  const events = await db.client.event.findMany({
    where: { id: { in: eventIds } },
    include: {
      organizer: true,
      tickets: true
    }
  });

  const eventMap = {};
  events.forEach(event => {
    eventMap[event.id] = event;
  });

  return eventIds.map(id => eventMap[id] || null);
};

const batchTickets = async (ticketIds) => {
  const tickets = await db.client.ticket.findMany({
    where: { id: { in: ticketIds } },
    include: {
      event: true
    }
  });

  const ticketMap = {};
  tickets.forEach(ticket => {
    ticketMap[ticket.id] = ticket;
  });

  return ticketIds.map(id => ticketMap[id] || null);
};

const batchTicketsByEvent = async (eventIds) => {
  const tickets = await db.client.ticket.findMany({
    where: { eventId: { in: eventIds } }
  });

  const ticketsByEvent = {};
  tickets.forEach(ticket => {
    if (!ticketsByEvent[ticket.eventId]) {
      ticketsByEvent[ticket.eventId] = [];
    }
    ticketsByEvent[ticket.eventId].push(ticket);
  });

  return eventIds.map(id => ticketsByEvent[id] || []);
};

const batchSessionsByEvent = async (eventIds) => {
  const sessions = await db.client.session.findMany({
    where: { eventId: { in: eventIds } },
    include: {
      speaker: true
    }
  });

  const sessionsByEvent = {};
  sessions.forEach(session => {
    if (!sessionsByEvent[session.eventId]) {
      sessionsByEvent[session.eventId] = [];
    }
    sessionsByEvent[session.eventId].push(session);
  });

  return eventIds.map(id => sessionsByEvent[id] || []);
};

const batchBookingsByEvent = async (eventIds) => {
  const bookings = await db.client.booking.findMany({
    where: {
      ticket: {
        eventId: { in: eventIds }
      }
    }
  });

  const bookingsByEvent = {};
  bookings.forEach(booking => {
    const eventId = booking.ticket.eventId;
    if (!bookingsByEvent[eventId]) {
      bookingsByEvent[eventId] = [];
    }
    bookingsByEvent[eventId].push(booking);
  });

  return eventIds.map(id => bookingsByEvent[id] || []);
};

const batchBookingAttendees = async (bookingIds) => {
  const attendees = await db.client.bookingAttendee.findMany({
    where: { bookingId: { in: bookingIds } }
  });

  const attendeesByBooking = {};
  attendees.forEach(attendee => {
    if (!attendeesByBooking[attendee.bookingId]) {
      attendeesByBooking[attendee.bookingId] = [];
    }
    attendeesByBooking[attendee.bookingId].push(attendee);
  });

  return bookingIds.map(id => attendeesByBooking[id] || []);
};

const batchPaymentsByBooking = async (bookingIds) => {
  const payments = await db.client.payment.findMany({
    where: { bookingId: { in: bookingIds } }
  });

  const paymentsByBooking = {};
  payments.forEach(payment => {
    if (!paymentsByBooking[payment.bookingId]) {
      paymentsByBooking[payment.bookingId] = [];
    }
    paymentsByBooking[payment.bookingId].push(payment);
  });

  return bookingIds.map(id => paymentsByBooking[id] || []);
};

const createContext = async ({ req, connection }) => {
  // Handle WebSocket connections for subscriptions
  if (connection) {
    return connection.context;
  }

  // Initialize DataLoaders
  const loaders = {
    user: new DataLoader(batchUsers),
    event: new DataLoader(batchEvents),
    ticket: new DataLoader(batchTickets),
    ticketsByEvent: new DataLoader(batchTicketsByEvent),
    sessionsByEvent: new DataLoader(batchSessionsByEvent),
    bookingsByEvent: new DataLoader(batchBookingsByEvent),
    booking: new DataLoader(batchUsers), // Reuse user batch function for booking
    bookingAttendees: new DataLoader(batchBookingAttendees),
    paymentsByBooking: new DataLoader(batchPaymentsByBooking)
  };

  // Get token from header
  const token = req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    return { 
      user: null, 
      db, 
      redis, 
      loaders,
      requireAuth: () => {
        throw new AuthenticationError('Authentication required');
      },
      requireRole: (roles) => {
        throw new AuthenticationError('Authentication required');
      },
      optionalAuth: () => {} // No-op for optional auth
    };
  }

  try {
    // Check if token is blacklisted
    const isBlacklisted = await redis.get(`blacklist:${token}`);
    if (isBlacklisted) {
      throw new Error('Token revoked');
    }

    const decoded = jwt.verify(token, config.jwt.secret);

    // Get user from database
    const user = await db.client.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        isActive: true,
        emailVerified: true,
        twoFactorEnabled: true,
        lastActiveAt: true
      }
    });

    if (!user || !user.isActive || user.status !== 'ACTIVE') {
      return { 
        user: null, 
        db, 
        redis, 
        loaders,
        requireAuth: () => {
          throw new AuthenticationError('Invalid user');
        },
        requireRole: (roles) => {
          throw new AuthenticationError('Invalid user');
        },
        optionalAuth: () => {} // No-op for optional auth
      };
    }

    // Update last active timestamp (debounced to avoid too many updates)
    const lastActiveKey = `user:last_active:${user.id}`;
    const lastActive = await redis.get(lastActiveKey);
    
    if (!lastActive || Date.now() - parseInt(lastActive) > 300000) { // 5 minutes
      await db.client.user.update({
        where: { id: user.id },
        data: { lastActiveAt: new Date() }
      });
      await redis.set(lastActiveKey, Date.now().toString(), { EX: 300 }); // 5 minutes
    }

    // Helper methods for resolvers
    const requireAuth = () => {
      if (!user) {
        throw new AuthenticationError('Authentication required');
      }
    };

    const requireRole = (roles) => {
      requireAuth();
      if (!roles.includes(user.role)) {
        throw new AuthenticationError(`Required roles: ${roles.join(', ')}`);
      }
    };

    const optionalAuth = () => {
      // No-op, just makes the user available if authenticated
    };

    return {
      user,
      db,
      redis,
      loaders,
      requireAuth,
      requireRole,
      optionalAuth
    };

  } catch (error) {
    logger.error('Context error:', error);
    
    return { 
      user: null, 
      db, 
      redis, 
      loaders,
      requireAuth: () => {
        throw new AuthenticationError('Invalid token');
      },
      requireRole: (roles) => {
        throw new AuthenticationError('Invalid token');
      },
      optionalAuth: () => {} // No-op for optional auth
    };
  }
};

// For subscriptions (WebSocket connections)
const createSubscriptionContext = async (connectionParams, webSocket) => {
  const token = connectionParams?.authorization;

  if (!token) {
    return { user: null, db, redis };
  }

  try {
    const decoded = jwt.verify(token, config.jwt.secret);
    
    const user = await db.client.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        status: true,
        isActive: true
      }
    });

    if (!user || !user.isActive || user.status !== 'ACTIVE') {
      return { user: null, db, redis };
    }

    return { user, db, redis };

  } catch (error) {
    logger.error('Subscription context error:', error);
    return { user: null, db, redis };
  }
};

module.exports = {
  createContext,
  createSubscriptionContext
};