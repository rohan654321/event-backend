// src/graphql/resolvers/common.resolver.js
// Common/shared GraphQL resolvers for utility queries, metadata, and reusable types

const { DateTimeResolver } = require('graphql-scalars');

module.exports = {
  DateTime: DateTimeResolver,

  Query: {
    health: async () => ({
      success: true,
      message: 'GraphQL API is healthy',
      timestamp: new Date().toISOString(),
    }),
    ping: () => 'pong 🏓',
    apiInfo: () => ({
      name: 'Event Management API',
      version: '1.0.0',
      environment: process.env.NODE_ENV || 'development',
    }),
  },

  Mutation: {
    echo: (_, { message }) => ({
      success: true,
      message: `Echo: ${message}`,
      timestamp: new Date().toISOString(),
    }),
  },
};

