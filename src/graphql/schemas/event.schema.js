// src/graphql/schemas/event.schema.js
const { gql } = require('apollo-server-express');

module.exports = gql`
  type Event {
    id: ID!
    title: String!
    description: String!
    excerpt: String
    slug: String!
    startDate: DateTime!
    endDate: DateTime!
    venue: String!
    address: String
    city: String!
    state: String
    country: String!
    postalCode: String
    timezone: String!
    coordinates: JSON
    image: String
    bannerImage: String
    status: EventStatus!
    capacity: Int!
    isPublic: Boolean!
    isFeatured: Boolean!
    isVirtual: Boolean!
    virtualUrl: String
    tags: [String!]!
    categories: [String!]!
    metadata: JSON
    createdAt: DateTime!
    updatedAt: DateTime!

    # Relationships
    organizer: User!
    tickets: [Ticket!]!
    sessions: [Session!]!
    booths: [Booth!]!
    sponsors: [Sponsor!]!
    promotions: [Promotion!]!
    documents: [Document!]!
    badges: [Badge!]!

    # Computed fields
    isLive: Boolean!
    isPast: Boolean!
    availableTickets: Int!
    totalRevenue: Float!
    attendeeCount: Int!
  }

  type Ticket {
    id: ID!
    event: Event!
    name: String!
    type: TicketType!
    price: Float!
    quantity: Int!
    sold: Int!
    reserved: Int!
    status: TicketStatus!
    description: String
    benefits: [String!]!
    startSale: DateTime
    endSale: DateTime
    maxPerOrder: Int
    metadata: JSON
    createdAt: DateTime!
    updatedAt: DateTime!

    # Computed fields
    available: Int!
    isOnSale: Boolean!
  }

  type Promotion {
    id: ID!
    event: Event!
    code: String!
    name: String!
    description: String
    discount: Float!
    type: String!
    maxUses: Int
    usedCount: Int!
    minAmount: Float
    startDate: DateTime!
    endDate: DateTime!
    isActive: Boolean!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Document {
    id: ID!
    event: Event!
    name: String!
    type: String!
    category: String
    fileUrl: String!
    version: String!
    description: String
    downloads: Int!
    isActive: Boolean!
    uploadedBy: User!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Badge {
    id: ID!
    event: Event!
    attendee: User!
    type: String!
    qrCode: String!
    isSent: Boolean!
    sentAt: DateTime
    design: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Sponsor {
    id: ID!
    event: Event!
    session: Session
    company: String!
    logo: String
    website: String
    level: String!
    amount: Float!
    benefits: [String!]!
    startDate: DateTime!
    endDate: DateTime!
    isActive: Boolean!
    metadata: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Booth {
    id: ID!
    event: Event!
    exhibitor: User!
    number: String!
    size: String!
    price: Float!
    status: String!
    leadsCount: Int!
    description: String
    amenities: [String!]!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type EventAnalytics {
    id: ID!
    event: Event!
    date: DateTime!
    period: String!
    pageViews: Int!
    uniqueVisitors: Int!
    registrations: Int!
    ticketSales: Int!
    revenue: Float!
    conversionRate: Float!
    bounceRate: Float!
    avgSessionDuration: Float!
    metadata: JSON
  }

  type AIInsight {
    id: ID!
    event: Event!
    type: String!
    title: String!
    description: String!
    data: JSON!
    confidence: Float!
    isActive: Boolean!
    actionItems: [String!]!
    generatedAt: DateTime!
  }

  # Input types
  input CreateEventInput {
    title: String!
    description: String!
    excerpt: String
    startDate: DateTime!
    endDate: DateTime!
    venue: String!
    address: String
    city: String!
    state: String
    country: String!
    timezone: String
    capacity: Int!
    isPublic: Boolean
    isVirtual: Boolean
    virtualUrl: String
    tags: [String!]
    categories: [String!]
  }

  input UpdateEventInput {
    title: String
    description: String
    excerpt: String
    startDate: DateTime
    endDate: DateTime
    venue: String
    address: String
    city: String
    state: String
    country: String
    timezone: String
    capacity: Int
    isPublic: Boolean
    isVirtual: Boolean
    virtualUrl: String
    tags: [String!]
    categories: [String!]
  }

  input EventFilter {
    status: EventStatus
    city: String
    country: String
    startDate: DateTime
    endDate: DateTime
    isVirtual: Boolean
    isFeatured: Boolean
    categories: [String!]
    search: String
  }

  type EventList {
    data: [Event!]!
    pagination: PageInfo!
  }
`;