const db = require('../../config/database');
const { AuthenticationError, ForbiddenError, UserInputError } = require('apollo-server-express');

const sessionResolver = {
  Query: {
    // Fetch all sessions for a specific event
    sessions: async (_, { eventId }) => {
      return db.client.session.findMany({
        where: { eventId },
        orderBy: { startTime: 'asc' },
      });
    },

    // Fetch a single session by ID
    session: async (_, { id }) => {
      const session = await db.client.session.findUnique({
        where: { id },
      });
      if (!session) throw new UserInputError('Session not found');
      return session;
    },
  },

  Mutation: {
    // Create a session (Organizer or Admin)
    createSession: async (
      _,
      { eventId, title, description, speakerId, startTime, endTime, room, capacity },
      { user }
    ) => {
      if (!user) throw new AuthenticationError('Not authenticated');

      const event = await db.client.event.findUnique({ where: { id: eventId } });
      if (!event) throw new UserInputError('Event not found');

      if (user.role !== 'ADMIN' && event.organizerId !== user.id)
        throw new ForbiddenError('You are not authorized to create sessions for this event');

      const session = await db.client.session.create({
        data: {
          eventId,
          title,
          description,
          speakerId,
          startTime,
          endTime,
          room,
          capacity,
          isLive: false,
        },
      });

      return session;
    },

    // Update a session
    updateSession: async (
      _,
      { id, title, description, speakerId, startTime, endTime, room, capacity, isLive },
      { user }
    ) => {
      if (!user) throw new AuthenticationError('Not authenticated');

      const session = await db.client.session.findUnique({ where: { id } });
      if (!session) throw new UserInputError('Session not found');

      const event = await db.client.event.findUnique({
        where: { id: session.eventId },
      });

      if (user.role !== 'ADMIN' && event.organizerId !== user.id)
        throw new ForbiddenError('You are not authorized to update this session');

      return db.client.session.update({
        where: { id },
        data: { title, description, speakerId, startTime, endTime, room, capacity, isLive },
      });
    },

    // Delete a session
    deleteSession: async (_, { id }, { user }) => {
      if (!user) throw new AuthenticationError('Not authenticated');

      const session = await db.client.session.findUnique({ where: { id } });
      if (!session) throw new UserInputError('Session not found');

      const event = await db.client.event.findUnique({
        where: { id: session.eventId },
      });

      if (user.role !== 'ADMIN' && event.organizerId !== user.id)
        throw new ForbiddenError('You are not authorized to delete this session');

      await db.client.session.delete({ where: { id } });
      return true;
    },
  },
};

module.exports = sessionResolver;
