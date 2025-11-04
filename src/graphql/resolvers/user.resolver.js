// src/graphql/resolvers/user.resolver.js
const userService = require('../../services/user.service');
const authService = require('../../services/auth.service');
const { AuthenticationError, ForbiddenError } = require('apollo-server-express');

const userResolvers = {
  Query: {
    users: async (_, { filter = {}, pagination = {} }, context) => {
      context.requireAuth();
      context.requireRole(['ADMIN']);

      const { role, status, search } = filter;
      const { page = 1, limit = 20 } = pagination;

      return await userService.searchUsers(search || '', {
        page,
        limit,
        role,
        status,
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });
    },

    user: async (_, { id }, context) => {
      context.requireAuth();

      const user = await userService.findById(id, {
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      if (!user) {
        throw new Error('User not found');
      }

      if (context.user.id !== id && context.user.role !== 'ADMIN') {
        throw new ForbiddenError('Not authorized to view this user');
      }

      return user;
    },

    me: async (_, __, context) => {
      context.requireAuth();

      return await userService.findById(context.user.id, {
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });
    }
  },

  Mutation: {
    register: async (_, { input }) => {
      return await authService.register(input);
    },

    login: async (_, { input }, context) => {
      return await authService.login(input.email, input.password, {
        ipAddress: context.req.ip,
        userAgent: context.req.get('User-Agent')
      });
    },

    refreshToken: async (_, { refreshToken }, context) => {
      return await authService.refreshToken(refreshToken, {
        ipAddress: context.req.ip,
        userAgent: context.req.get('User-Agent')
      });
    },

    logout: async (_, { refreshToken }, context) => {
      context.requireAuth();

      await authService.logout(context.user.id, refreshToken, {
        ipAddress: context.req.ip,
        userAgent: context.req.get('User-Agent')
      });

      return true;
    },

    changePassword: async (_, { input }, context) => {
      context.requireAuth();

      await authService.changePassword(
        context.user.id,
        input.currentPassword,
        input.newPassword,
        {
          ipAddress: context.req.ip,
          userAgent: context.req.get('User-Agent')
        }
      );

      return true;
    },

    forgotPassword: async (_, { email }) => {
      await authService.forgotPassword(email);
      return true;
    },

    resetPassword: async (_, { input }) => {
      await authService.resetPassword(input.token, input.newPassword);
      return true;
    },

    verifyEmail: async (_, { token }) => {
      await authService.verifyEmail(token);
      return true;
    },

    updateProfile: async (_, { input }, context) => {
      context.requireAuth();

      return await userService.updateUserProfile(context.user.id, input);
    },

    updateAttendeeProfile: async (_, { input }, context) => {
      context.requireAuth();
      context.requireRole(['ATTENDEE']);

      return await userService.updateAttendeeProfile(context.user.id, input);
    }
  },

  User: {
    fullName: (parent) => {
      return `${parent.firstName} ${parent.lastName}`;
    },

    isActive: (parent) => {
      return parent.status === 'ACTIVE' && parent.isActive;
    },

    attendeeProfile: async (parent) => {
      if (parent.attendeeProfile) return parent.attendeeProfile;
      
      return await userService.getAttendeeProfile(parent.id);
    },

    exhibitorProfile: async (parent) => {
      if (parent.exhibitorProfile) return parent.exhibitorProfile;
      
      return await userService.getExhibitorProfile(parent.id);
    },

    speakerProfile: async (parent) => {
      if (parent.speakerProfile) return parent.speakerProfile;
      
      return await userService.getSpeakerProfile(parent.id);
    },

    organizerProfile: async (parent) => {
      if (parent.organizerProfile) return parent.organizerProfile;
      
      return await userService.getOrganizerProfile(parent.id);
    }
  }
};

module.exports = userResolvers;