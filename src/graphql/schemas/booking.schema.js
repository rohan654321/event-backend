const { gql } = require("apollo-server-express")

const bookingSchema = gql`
  type BookingAttendee {
    id: ID!
    bookingId: ID!
    firstName: String!
    lastName: String!
    email: String!
    company: String
    jobTitle: String
    dietaryRequirements: String
    accessibilityNeeds: String
    checkedIn: Boolean!
    checkInTime: DateTime
    qrCode: String
    createdAt: DateTime!
    
    # Relations
    booking: Booking!
  }


  extend type Query {
    bookings(filter: BookingFilter, pagination: PaginationInput): BookingList
    booking(id: ID!): Booking
    myBookings(filter: BookingFilter, pagination: PaginationInput): BookingList
    eventBookings(eventId: ID!, pagination: PaginationInput): BookingList
  }

  extend type Mutation {
    createBooking(input: CreateBookingInput!): Booking!
    confirmBooking(id: ID!, payment: PaymentInput!): Booking!
    cancelBooking(id: ID!, reason: String): Booking!
    checkInBooking(id: ID!, attendeeEmail: String): Booking!
  }
`

module.exports = bookingSchema
