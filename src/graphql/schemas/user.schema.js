// src/graphql/schemas/user.schema.js
const { gql } = require('apollo-server-express');

module.exports = gql`
  type User {
    id: ID!
    email: String!
    firstName: String!
    lastName: String!
    avatar: String
    phone: String
    bio: String
    role: UserRole!
    status: UserStatus!
    emailVerified: Boolean!
    phoneVerified: Boolean!
    twoFactorEnabled: Boolean!
    timezone: String!
    language: String!
    lastLoginAt: DateTime
    lastActiveAt: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!

    # Profile relationships
    attendeeProfile: AttendeeProfile
    exhibitorProfile: ExhibitorProfile
    speakerProfile: SpeakerProfile
    organizerProfile: OrganizerProfile

    # Computed fields
    fullName: String!
    isActive: Boolean!
  }

  type AttendeeProfile {
    id: ID!
    userId: ID!
    company: String
    jobTitle: String
    industry: String
    interests: [String!]!
    skills: [String!]!
    experience: String
    location: String
    timezone: String
    website: String
    linkedin: String
    twitter: String
    github: String
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type ExhibitorProfile {
    id: ID!
    userId: ID!
    company: String!
    website: String
    description: String
    industry: String
    logo: String
    bannerImage: String
    employees: Int
    revenue: String
    foundedYear: Int
    headquarters: String
    socialLinks: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type SpeakerProfile {
    id: ID!
    userId: ID!
    title: String
    organization: String
    expertise: [String!]!
    website: String
    linkedin: String
    twitter: String
    github: String
    hourlyRate: Float
    travelPreferences: String
    availability: JSON
    isPublic: Boolean!
    rating: Float
    totalTalks: Int!
    totalReviews: Int!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type OrganizerProfile {
    id: ID!
    userId: ID!
    company: String!
    taxId: String
    address: String
    phone: String
    website: String
    logo: String
    description: String
    socialLinks: JSON
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Connection {
    id: ID!
    requester: User!
    receiver: User!
    status: ConnectionStatus!
    message: String
    mutualConnections: Int!
    notes: String
    lastInteraction: DateTime
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type Message {
    id: ID!
    sender: User!
    receiver: User!
    content: String!
    messageType: String!
    attachments: [String!]!
    isRead: Boolean!
    createdAt: DateTime!
    updatedAt: DateTime!
  }

  type AuthPayload {
    token: String!
    refreshToken: String!
    user: User!
  }

  type UserStats {
    id: ID!
    userId: ID!
    totalEvents: Int!
    totalConnections: Int!
    totalAppointments: Int!
    totalSessions: Int!
    totalBookings: Int!
    totalRevenue: Float!
    avgRating: Float!
    engagementScore: Float!
    lastActive: DateTime!
    updatedAt: DateTime!
  }

  type UserEngagement {
    events: [JSON!]!
    eventCounts: JSON!
    engagementScore: Float!
    lastActive: DateTime
  }

  # Input types
  input RegisterInput {
    email: String!
    password: String!
    firstName: String!
    lastName: String!
    role: UserRole!
    phone: String
    timezone: String
    language: String
  }

  input LoginInput {
    email: String!
    password: String!
  }

  input ChangePasswordInput {
    currentPassword: String!
    newPassword: String!
  }

  input ResetPasswordInput {
    token: String!
    newPassword: String!
  }

  input UpdateProfileInput {
    firstName: String
    lastName: String
    phone: String
    bio: String
    timezone: String
    language: String
  }

  input UpdateAttendeeProfileInput {
    company: String
    jobTitle: String
    industry: String
    interests: [String!]
    skills: [String!]
    experience: String
    location: String
    website: String
    linkedin: String
    twitter: String
    github: String
  }

  input UserFilter {
    role: UserRole
    status: UserStatus
    search: String
  }

  type UserList {
    data: [User!]!
    pagination: PageInfo!
  }
`;