const { gql } = require('apollo-server-express');

const bookingSchema = gql`
  type Booking {
    id: ID!
    eventId: ID!
    userId: ID!
    status: String
  }

  extend type Query {
    bookings: [Booking]
  }

  extend type Mutation {
    createBooking(eventId: ID!): Booking
  }
`;

module.exports = bookingSchema;
