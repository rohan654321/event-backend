// src/services/session.service.js
const BaseService = require('./base.service');
const db = require('../config/database');
const redis = require('../config/redis');
const kafka = require('../config/kafka');
const logger = require('../utils/logger');

class SessionService extends BaseService {
  constructor() {
    super('Session');
  }

  async createSession(sessionData, eventId) {
    const session = await this.create({
      ...sessionData,
      eventId
    }, {
      include: {
        speaker: {
          include: {
            speakerProfile: true
          }
        },
        event: true
      }
    });

    await kafka.sendMessage('session.created', {
      sessionId: session.id,
      eventId,
      speakerId: session.speakerId
    });

    return session;
  }

  async getSessionWithDetails(sessionId) {
    return await this.findById(sessionId, {
      include: {
        speaker: {
          include: {
            speakerProfile: true
          }
        },
        event: {
          select: {
            id: true,
            title: true,
            startDate: true,
            endDate: true
          }
        },
        materials: true,
        polls: {
          include: {
            options: true
          }
        },
        feedback: {
          include: {
            attendee: {
              select: {
                firstName: true,
                lastName: true
              }
            }
          }
        },
        questions: {
          include: {
            attendee: {
              select: {
                firstName: true,
                lastName: true
              }
            },
            answeredBy: {
              select: {
                firstName: true,
                lastName: true
              }
            }
          },
          orderBy: { votes: 'desc' }
        },
        _count: {
          select: {
            attendees: true
          }
        }
      },
      useCache: true,
      cacheTtl: 300
    });
  }

  async addAttendeeToSession(sessionId, userId) {
    const session = await this.findById(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    // Check if session has capacity
    if (session.capacity) {
      const attendeeCount = await db.client._SessionAttendees.count({
        where: { sessionId }
      });
      
      if (attendeeCount >= session.capacity) {
        throw new Error('Session is at full capacity');
      }
    }

    // Add attendee to session
    await db.client._SessionAttendees.upsert({
      where: {
        sessionId_attendeeId: {
          sessionId,
          attendeeId: userId
        }
      },
      update: {},
      create: {
        sessionId,
        attendeeId: userId,
        joinedAt: new Date()
      }
    });

    await kafka.sendMessage('session.attendance', {
      sessionId,
      userId,
      action: 'JOINED'
    });

    return await this.getSessionWithDetails(sessionId);
  }

  async removeAttendeeFromSession(sessionId, userId) {
    await db.client._SessionAttendees.delete({
      where: {
        sessionId_attendeeId: {
          sessionId,
          attendeeId: userId
        }
      }
    });

    await kafka.sendMessage('session.attendance', {
      sessionId,
      userId,
      action: 'LEFT'
    });

    return await this.getSessionWithDetails(sessionId);
  }

  async getSessionAttendees(sessionId, options = {}) {
    const { page = 1, limit = 50 } = options;
    
    const attendees = await db.client._SessionAttendees.findMany({
      where: { sessionId },
      include: {
        attendee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            attendeeProfile: {
              select: {
                company: true,
                jobTitle: true
              }
            }
          }
        }
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { joinedAt: 'desc' }
    });

    const total = await db.client._SessionAttendees.count({
      where: { sessionId }
    });

    return {
      data: attendees.map(a => a.attendee),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  async submitFeedback(sessionId, userId, feedbackData) {
    const { rating, comment, isAnonymous } = feedbackData;

    const existingFeedback = await db.client.feedback.findUnique({
      where: {
        sessionId_attendeeId: {
          sessionId,
          attendeeId: userId
        }
      }
    });

    if (existingFeedback) {
      throw new Error('Feedback already submitted for this session');
    }

    const feedback = await db.client.feedback.create({
      data: {
        sessionId,
        attendeeId: userId,
        rating,
        comment,
        isAnonymous
      },
      include: {
        attendee: {
          select: {
            firstName: true,
            lastName: true
          }
        }
      }
    });

    // Update session rating
    await this.updateSessionRating(sessionId);

    await kafka.sendMessage('session.feedback.submitted', {
      sessionId,
      userId,
      rating
    });

    return feedback;
  }

  async updateSessionRating(sessionId) {
    const feedbackStats = await db.client.feedback.aggregate({
      where: { sessionId },
      _avg: {
        rating: true
      },
      _count: {
        rating: true
      }
    });

    // You might want to store this in a separate session stats table
    await kafka.sendMessage('session.rating.updated', {
      sessionId,
      averageRating: feedbackStats._avg.rating,
      totalRatings: feedbackStats._count.rating
    });
  }

  async askQuestion(sessionId, userId, questionData) {
    const { question, isAnonymous } = questionData;

    const sessionQuestion = await db.client.question.create({
      data: {
        sessionId,
        attendeeId: userId,
        question,
        isAnonymous
      },
      include: {
        attendee: {
          select: {
            firstName: true,
            lastName: true
          }
        }
      }
    });

    await kafka.sendMessage('session.question.asked', {
      sessionId,
      userId,
      questionId: sessionQuestion.id
    });

    return sessionQuestion;
  }

  async answerQuestion(questionId, answer, answeredById) {
    const answeredQuestion = await db.client.question.update({
      where: { id: questionId },
      data: {
        answer,
        isAnswered: true,
        answeredById,
        answeredAt: new Date()
      },
      include: {
        attendee: {
          select: {
            firstName: true,
            lastName: true,
            email: true
          }
        },
        answeredBy: {
          select: {
            firstName: true,
            lastName: true
          }
        }
      }
    });

    await kafka.sendMessage('session.question.answered', {
      questionId,
      sessionId: answeredQuestion.sessionId,
      answeredById
    });

    return answeredQuestion;
  }

  async voteQuestion(questionId, userId) {
    const question = await db.client.question.findUnique({
      where: { id: questionId }
    });

    if (!question) {
      throw new Error('Question not found');
    }

    const updatedQuestion = await db.client.question.update({
      where: { id: questionId },
      data: {
        votes: { increment: 1 }
      }
    });

    await kafka.sendMessage('session.question.voted', {
      questionId,
      userId,
      sessionId: question.sessionId
    });

    return updatedQuestion;
  }

  async getEventSessions(eventId, options = {}) {
    const { page = 1, limit = 50, type, speakerId } = options;
    
    const where = { eventId };
    if (type) where.type = type;
    if (speakerId) where.speakerId = speakerId;

    return await this.findMany(where, {
      page,
      limit,
      include: {
        speaker: {
          include: {
            speakerProfile: true
          }
        },
        _count: {
          select: {
            attendees: true,
            questions: true,
            feedback: true
          }
        }
      },
      sort: 'startTime',
      order: 'asc'
    });
  }

  async goLive(sessionId) {
    const session = await this.update(sessionId, {
      isLive: true
    }, {
      include: {
        speaker: true,
        event: true
      }
    });

    await kafka.sendMessage('session.live.started', {
      sessionId,
      eventId: session.eventId
    });

    return session;
  }

  async endLive(sessionId) {
    const session = await this.update(sessionId, {
      isLive: false
    });

    await kafka.sendMessage('session.live.ended', {
      sessionId
    });

    return session;
  }
}

module.exports = new SessionService();