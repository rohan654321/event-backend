const { gql } = require("apollo-server-express")

const typeDefs = gql`
  scalar DateTime
  scalar JSON

  input PaginationInput {
    page: Int
    limit: Int
    sort: String
    order: SortOrder
  }

  enum SortOrder {
    ASC
    DESC
  }

  type PaginationInfo {
    page: Int!
    limit: Int!
    total: Int!
    pages: Int!
    hasNext: Boolean!
    hasPrev: Boolean!
  }

  enum UserRole {
    ATTENDEE
    EXHIBITOR
    ORGANIZER
    SPEAKER
    ADMIN
    MODERATOR
    VOLUNTEER
  }

  enum UserStatus {
    ACTIVE
    INACTIVE
    SUSPENDED
    PENDING_VERIFICATION
  }

  enum EventStatus {
    DRAFT
    PUBLISHED
    LIVE
    COMPLETED
    CANCELLED
    POSTPONED
    ARCHIVED
  }

  enum TicketType {
    STANDARD
    VIP
    EARLY_BIRD
    GROUP
    STUDENT
    SPEAKER
    SPONSOR
  }

  enum TicketStatus {
    AVAILABLE
    SOLD_OUT
    LIMITED
    HIDDEN
    COMING_SOON
  }

  enum BookingStatus {
    PENDING
    CONFIRMED
    CANCELLED
    CHECKED_IN
    REFUNDED
    EXPIRED
  }

  enum PaymentMethod {
    CREDIT_CARD
    DEBIT_CARD
    PAYPAL
    BANK_TRANSFER
    STRIPE
    CRYPTO
  }

  enum PaymentStatus {
    PENDING
    PROCESSING
    COMPLETED
    FAILED
    REFUNDED
    CANCELLED
    DISPUTED
  }

  enum SessionType {
    KEYNOTE
    WORKSHOP
    PANEL
    BREAKOUT
    NETWORKING
    LIGHTNING_TALK
  }

  enum ConnectionStatus {
    PENDING
    CONNECTED
    REJECTED
    BLOCKED
  }

  enum AppointmentStatus {
    PENDING
    CONFIRMED
    CANCELLED
    COMPLETED
    NO_SHOW
  }

  enum NotificationChannel {
    EMAIL
    SMS
    PUSH
    IN_APP
    WEBHOOK
  }

  enum NotificationPriority {
    LOW
    MEDIUM
    HIGH
    URGENT
  }

  enum AnalyticsPeriod {
    TODAY
    YESTERDAY
    LAST_7_DAYS
    LAST_30_DAYS
    LAST_90_DAYS
    CUSTOM
  }

  type User {
    id: ID!
    firstName: String!
    lastName: String!
    email: String!
    phone: String
    avatar: String
    bio: String
    location: String
    role: UserRole!
    status: UserStatus!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type UserList {
    data: [User!]!
    pagination: PaginationInfo!
  }

  input UserFilter {
    role: UserRole
    status: UserStatus
    search: String
  }

  type Ticket {
    id: ID!
    eventId: ID!
    type: TicketType!
    status: TicketStatus!
    price: Float!
    quantity: Int!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Event {
    id: ID!
    title: String!
    slug: String!
    description: String
    status: EventStatus!
    startDate: DateTime!
    endDate: DateTime!
    location: String
    createdAt: DateTime!
    updatedAt: DateTime!
    tickets: [Ticket!]!
  }

  type EventList {
    data: [Event!]!
    pagination: PaginationInfo!
  }

  input EventFilter {
    status: EventStatus
    title: String
  }

  type Booking {
    id: ID!
    ticketId: ID!
    attendeeId: ID!
    status: BookingStatus!
    quantity: Int!
    totalAmount: Float!
    currency: String!
    bookingDate: DateTime!
    checkInDate: DateTime
    cancellationDate: DateTime
    cancellationReason: String
    specialRequirements: String
    promoCode: String
    discountAmount: Float
    createdAt: DateTime!
    updatedAt: DateTime!
    ticket: Ticket!
    attendee: User!
  }

  type BookingList {
    data: [Booking!]!
    pagination: PaginationInfo!
  }

  input BookingFilter {
    status: BookingStatus
    eventId: ID
    attendeeId: ID
    dateFrom: DateTime
    dateTo: DateTime
  }

  input CreateBookingInput {
    ticketId: ID!
    quantity: Int!
    attendees: [BookingAttendeeInput!]!
    promoCode: String
    specialRequirements: String
  }

  input BookingAttendeeInput {
    firstName: String!
    lastName: String!
    email: String!
    company: String
    jobTitle: String
    dietaryRequirements: String
    accessibilityNeeds: String
  }

  input PaymentInput {
    method: PaymentMethod!
    amount: Float!
    currency: String!
    transactionId: String
    paymentIntentId: String
    cardLastFour: String
    cardBrand: String
  }

  type Session {
    id: ID!
    eventId: ID!
    title: String!
    type: SessionType!
    description: String
    startTime: DateTime!
    endTime: DateTime!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type SessionList {
    data: [Session!]!
    pagination: PaginationInfo!
  }

  input SessionFilter {
    type: SessionType
    title: String
  }

  input CreateSessionInput {
    eventId: ID!
    title: String!
    type: SessionType!
    description: String
    startTime: DateTime!
    endTime: DateTime!
  }

  input UpdateSessionInput {
    title: String
    description: String
    startTime: DateTime
    endTime: DateTime
  }

  type Connection {
    id: ID!
    userId: ID!
    connectedUserId: ID!
    status: ConnectionStatus!
    message: String
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Feedback {
    id: ID!
    sessionId: ID!
    userId: ID!
    rating: Int!
    comment: String
    createdAt: DateTime!
  }

  type Question {
    id: ID!
    sessionId: ID!
    userId: ID!
    content: String!
    votes: Int!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Message {
    id: ID!
    senderId: ID!
    recipientId: ID!
    content: String!
    createdAt: DateTime!
  }

  type Notification {
    id: ID!
    userId: ID!
    message: String!
    read: Boolean!
    createdAt: DateTime!
  }

  type EventAnalytics {
    eventId: ID!
    totalBookings: Int!
    totalRevenue: Float!
    checkedIn: Int!
    cancelled: Int!
  }

  type PlatformAnalytics {
    totalUsers: Int!
    totalEvents: Int!
    totalBookings: Int!
    totalRevenue: Float!
  }

  type UserEngagement {
    userId: ID!
    eventsAttended: Int!
    eventsSpeaking: Int!
    connections: Int!
  }

  type AIInsight {
    id: ID!
    eventId: ID!
    insight: String!
    createdAt: DateTime!
  }

  type Query {
    users(filter: UserFilter, pagination: PaginationInput): UserList
    user(id: ID!): User
    me: User
    events(filter: EventFilter, pagination: PaginationInput): EventList
    event(id: ID!): Event
    eventBySlug(slug: String!): Event
    featuredEvents(limit: Int): [Event]
    myEvents(pagination: PaginationInput): EventList
    sessions(eventId: ID!, filter: SessionFilter, pagination: PaginationInput): SessionList
    session(id: ID!): Session
    mySessions(eventId: ID): [Session]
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
`

module.exports = typeDefs
