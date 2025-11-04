// src/graphql/schemas/common.schema.js
const { gql } = require('apollo-server-express');

module.exports = gql`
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

  type PageInfo {
    page: Int!
    limit: Int!
    total: Int!
    pages: Int!
    hasNext: Boolean!
    hasPrev: Boolean!
  }
`;