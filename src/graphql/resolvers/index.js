// src/graphql/resolvers/index.js
const { mergeResolvers } = require('@graphql-tools/merge');
const userResolvers = require('./user.resolver');
const eventResolvers = require('./event.resolver');
const bookingResolvers = require('./booking.resolver');
const sessionResolvers = require('./session.resolver');
const commonResolvers = require('./common.resolver');

const resolvers = mergeResolvers([
  commonResolvers,
  userResolvers,
  eventResolvers,
  bookingResolvers,
  sessionResolvers
]);

module.exports = resolvers;