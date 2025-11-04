// src/graphql/schemas/index.js
const { gql } = require('apollo-server-express');
const userSchema = require('./user.schema');
const eventSchema = require('./event.schema');
const bookingSchema = require('./booking.schema');
const sessionSchema = require('./session.schema');
const commonSchema = require('./common.schema');

const typeDefs = gql`
  ${commonSchema}
  ${userSchema}
  ${eventSchema}
  ${bookingSchema}
  ${sessionSchema}

  type Query {
    # User queries
    users(filter: UserFilter, pagination: PaginationInput): UserList
    user(id: ID!): User
    me: User
    
    # Event queries
    events(filter: EventFilter, pagination: PaginationInput): EventList
    event(id: ID!): Event
    eventBySlug(slug: String!): Event
    featuredEvents(limit: Int): [Event]
    myEvents(pagination: PaginationInput): EventList
    
    # Booking queries
    bookings(filter: BookingFilter, pagination: PaginationInput): BookingList
    booking(id: ID!): Booking
    myBookings(filter: BookingFilter, pagination: PaginationInput): BookingList
    eventBookings(eventId: ID!, pagination: PaginationInput): BookingList
    
    # Session queries
    sessions(eventId: ID!, filter: SessionFilter, pagination: PaginationInput): SessionList
    session(id: ID!): Session
    mySessions(eventId: ID): [Session]
    
    # Analytics queries
    eventAnalytics(eventId: ID!, period: AnalyticsPeriod): EventAnalytics
    platformAnalytics(period: AnalyticsPeriod): PlatformAnalytics
    userEngagement(userId: ID!): UserEngagement
    aiInsights(eventId: ID!): [AIInsight]
  }

  type Mutation {
    # Auth mutations
    register(input: RegisterInput!): AuthPayload!
    login(input: LoginInput!): AuthPayload!
    refreshToken(refreshToken: String!): AuthPayload!
    logout(refreshToken: String): Boolean!
    changePassword(input: ChangePasswordInput!): Boolean!
    forgotPassword(email: String!): Boolean!
    resetPassword(input: ResetPasswordInput!): Boolean!
    verifyEmail(token: String!): Boolean!
    
    # User mutations
    updateProfile(input: UpdateProfileInput!): User!
    updateAttendeeProfile(input: UpdateAttendeeProfileInput!): User!
    
    # Event mutations
    createEvent(input: CreateEventInput!): Event!
    updateEvent(id: ID!, input: UpdateEventInput!): Event!
    publishEvent(id: ID!): Event!
    cancelEvent(id: ID!, reason: String): Event!
    
    # Booking mutations
    createBooking(input: CreateBookingInput!): Booking!
    confirmBooking(id: ID!, payment: PaymentInput!): Booking!
    cancelBooking(id: ID!, reason: String): Booking!
    checkInBooking(id: ID!, attendeeEmail: String): Booking!
    
    # Session mutations
    createSession(input: CreateSessionInput!): Session!
    updateSession(id: ID!, input: UpdateSessionInput!): Session!
    addSessionAttendee(sessionId: ID!): Session!
    removeSessionAttendee(sessionId: ID!): Session!
    submitFeedback(input: SubmitFeedbackInput!): Feedback!
    askQuestion(input: AskQuestionInput!): Question!
    answerQuestion(input: AnswerQuestionInput!): Question!
    voteQuestion(questionId: ID!): Question!
    goLive(sessionId: ID!): Session!
    endLive(sessionId: ID!): Session!
    
    # Connection mutations
    sendConnectionRequest(userId: ID!, message: String): Connection!
    acceptConnectionRequest(id: ID!): Connection!
    rejectConnectionRequest(id: ID!): Connection!
    removeConnection(id: ID!): Boolean!
    
    # Notification mutations
    markNotificationAsRead(id: ID!): Notification!
    markAllNotificationsAsRead: Boolean!
  }

  type Subscription {
    # Real-time subscriptions
    sessionLive(sessionId: ID!): Session
    bookingConfirmed(userId: ID!): Booking
    newMessage(userId: ID!): Message
    notificationReceived(userId: ID!): Notification
  }
`;

module.exports = typeDefs;