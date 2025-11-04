// src/models/index.js
// This file exports all models for easy access
const db = require('../config/database');

module.exports = {
  // User related models
  User: db.client.user,
  AttendeeProfile: db.client.attendeeProfile,
  ExhibitorProfile: db.client.exhibitorProfile,
  SpeakerProfile: db.client.speakerProfile,
  OrganizerProfile: db.client.organizerProfile,
  
  // Security models
  RefreshToken: db.client.refreshToken,
  LoginHistory: db.client.loginHistory,
  SecurityLog: db.client.securityLog,
  
  // Event related models
  Event: db.client.event,
  Ticket: db.client.ticket,
  Booking: db.client.booking,
  BookingAttendee: db.client.bookingAttendee,
  WaitlistEntry: db.client.waitlistEntry,
  
  // Session related models
  Session: db.client.session,
  Material: db.client.material,
  Feedback: db.client.feedback,
  Question: db.client.question,
  
  // Networking models
  Connection: db.client.connection,
  Message: db.client.message,
  Appointment: db.client.appointment,
  
  // Exhibition models
  Booth: db.client.booth,
  Lead: db.client.lead,
  Sponsor: db.client.sponsor,
  
  // Engagement models
  Poll: db.client.poll,
  PollOption: db.client.pollOption,
  PollVote: db.client.pollVote,
  Badge: db.client.badge,
  
  // Content models
  BlogPost: db.client.blogPost,
  BlogComment: db.client.blogComment,
  Document: db.client.document,
  Promotion: db.client.promotion,
  Contract: db.client.contract,
  
  // Payment models
  Payment: db.client.payment,
  
  // Notification models
  Notification: db.client.notification,
  
  // Support models
  SupportTicket: db.client.supportTicket,
  SupportMessage: db.client.supportMessage,
  
  // Real-time models
  ChatRoom: db.client.chatRoom,
  ChatMessage: db.client.chatMessage,
  
  // Marketing models
  EmailCampaign: db.client.emailCampaign,
  Webhook: db.client.webhook,
  Integration: db.client.integration,
  
  // Analytics models
  EventAnalytics: db.client.eventAnalytics,
  UserStats: db.client.userStats,
  AIInsight: db.client.aiInsight
};