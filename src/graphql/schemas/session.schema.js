const { gql } = require('apollo-server-express');

const sessionSchema = gql`
  """
  Represents a session within an event (like a talk, workshop, or panel).
  """
  type Session {
    id: ID!
    eventId: ID!
    title: String!
    description: String
    speakerId: ID
    startTime: String
    endTime: String
    room: String
    capacity: Int
    isLive: Boolean
    createdAt: String
    updatedAt: String
  }

  extend type Query {
    """
    Get all sessions for a given event
    """
    sessions(eventId: ID!): [Session]

    """
    Get a specific session by ID
    """
    session(id: ID!): Session
  }

  extend type Mutation {
    """
    Create a new session (Organizer/Admin only)
    """
    createSession(
      eventId: ID!
      title: String!
      description: String
      speakerId: ID
      startTime: String
      endTime: String
      room: String
      capacity: Int
    ): Session

    """
    Update an existing session (Organizer/Admin only)
    """
    updateSession(
      id: ID!
      title: String
      description: String
      speakerId: ID
      startTime: String
      endTime: String
      room: String
      capacity: Int
      isLive: Boolean
    ): Session

    """
    Delete a session (Admin only)
    """
    deleteSession(id: ID!): Boolean
  }
`;

module.exports = sessionSchema;
