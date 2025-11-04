// src/middleware/validation.js
const Joi = require('joi');
const { SecurityUtils } = require('../utils/security');
const logger = require('../utils/logger');

class ValidationMiddleware {
  // Common validation schemas
  schemas = {
    id: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
    email: Joi.string().email().required().custom(this.validateEmail, 'Email validation'),
    password: Joi.string().min(8).max(100).required().custom(this.validatePassword, 'Password validation'),
    phone: Joi.string().pattern(/^\+?[\d\s-()]+$/).custom(this.validatePhone, 'Phone validation'),
    url: Joi.string().uri(),
    date: Joi.date().iso(),
    json: Joi.alternatives().try(Joi.object(), Joi.array()),
    pagination: {
      page: Joi.number().integer().min(1).default(1),
      limit: Joi.number().integer().min(1).max(100).default(20),
      sort: Joi.string(),
      order: Joi.string().valid('asc', 'desc').default('desc')
    }
  };

  // Custom validation methods
  validateEmail(value, helpers) {
    if (!SecurityUtils.validateEmail(value)) {
      return helpers.error('any.invalid');
    }
    return value;
  }

  validatePassword(value, helpers) {
    const strength = SecurityUtils.checkPasswordStrength(value);
    if (!strength.isValid) {
      return helpers.error('any.invalid', {
        message: 'Password does not meet security requirements'
      });
    }
    return value;
  }

  validatePhone(value, helpers) {
    if (!SecurityUtils.validatePhone(value)) {
      return helpers.error('any.invalid');
    }
    return value;
  }

  // Validate request body
  validateBody = (schema) => {
    return (req, res, next) => {
      const { error, value } = schema.validate(req.body, {
        abortEarly: false,
        stripUnknown: true
      });

      if (error) {
        const errors = error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message
        }));

        return res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors
        });
      }

      req.body = value;
      next();
    };
  };

  // Validate request query
  validateQuery = (schema) => {
    return (req, res, next) => {
      const { error, value } = schema.validate(req.query, {
        abortEarly: false,
        stripUnknown: true
      });

      if (error) {
        const errors = error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message
        }));

        return res.status(400).json({
          success: false,
          error: 'Invalid query parameters',
          details: errors
        });
      }

      req.query = value;
      next();
    };
  };

  // Validate request params
  validateParams = (schema) => {
    return (req, res, next) => {
      const { error, value } = schema.validate(req.params, {
        abortEarly: false,
        stripUnknown: true
      });

      if (error) {
        const errors = error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message
        }));

        return res.status(400).json({
          success: false,
          error: 'Invalid URL parameters',
          details: errors
        });
      }

      req.params = value;
      next();
    };
  };

  // Specific validation schemas
  auth = {
    register: Joi.object({
      email: this.schemas.email,
      password: this.schemas.password,
      firstName: Joi.string().min(1).max(50).required(),
      lastName: Joi.string().min(1).max(50).required(),
      role: Joi.string().valid('ATTENDEE', 'EXHIBITOR', 'SPEAKER', 'ORGANIZER').required(),
      phone: this.schemas.phone.optional(),
      timezone: Joi.string().default('UTC'),
      language: Joi.string().default('en')
    }),

    login: Joi.object({
      email: this.schemas.email,
      password: Joi.string().required()
    }),

    refresh: Joi.object({
      refreshToken: Joi.string().required()
    }),

    changePassword: Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: this.schemas.password
    }),

    forgotPassword: Joi.object({
      email: this.schemas.email
    }),

    resetPassword: Joi.object({
      token: Joi.string().required(),
      newPassword: this.schemas.password
    }),

    verifyEmail: Joi.object({
      token: Joi.string().required()
    }),

    twoFactor: Joi.object({
      token: Joi.string().length(6).required()
    })
  };

  user = {
    updateProfile: Joi.object({
      firstName: Joi.string().min(1).max(50).optional(),
      lastName: Joi.string().min(1).max(50).optional(),
      phone: this.schemas.phone.optional(),
      bio: Joi.string().max(500).optional(),
      timezone: Joi.string().optional(),
      language: Joi.string().optional(),
      avatar: Joi.string().uri().optional()
    }),

    updateAttendeeProfile: Joi.object({
      company: Joi.string().max(100).optional(),
      jobTitle: Joi.string().max(100).optional(),
      industry: Joi.string().max(100).optional(),
      interests: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      skills: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      experience: Joi.string().valid('BEGINNER', 'INTERMEDIATE', 'EXPERT').optional(),
      location: Joi.string().max(100).optional(),
      website: this.schemas.url.optional(),
      linkedin: this.schemas.url.optional(),
      twitter: this.schemas.url.optional(),
      github: this.schemas.url.optional()
    }),

    updateExhibitorProfile: Joi.object({
      company: Joi.string().max(100).required(),
      website: this.schemas.url.optional(),
      description: Joi.string().max(1000).optional(),
      industry: Joi.string().max(100).optional(),
      logo: Joi.string().uri().optional(),
      bannerImage: Joi.string().uri().optional(),
      employees: Joi.number().integer().min(1).optional(),
      revenue: Joi.string().max(50).optional(),
      foundedYear: Joi.number().integer().min(1900).max(new Date().getFullYear()).optional(),
      headquarters: Joi.string().max(100).optional(),
      socialLinks: this.schemas.json.optional()
    }),

    updateSpeakerProfile: Joi.object({
      title: Joi.string().max(100).optional(),
      organization: Joi.string().max(100).optional(),
      expertise: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      website: this.schemas.url.optional(),
      linkedin: this.schemas.url.optional(),
      twitter: this.schemas.url.optional(),
      github: this.schemas.url.optional(),
      hourlyRate: Joi.number().min(0).optional(),
      travelPreferences: Joi.string().max(500).optional(),
      availability: this.schemas.json.optional(),
      isPublic: Joi.boolean().optional()
    }),

    updateOrganizerProfile: Joi.object({
      company: Joi.string().max(100).required(),
      taxId: Joi.string().max(50).optional(),
      address: Joi.string().max(500).optional(),
      phone: this.schemas.phone.optional(),
      website: this.schemas.url.optional(),
      logo: Joi.string().uri().optional(),
      description: Joi.string().max(1000).optional(),
      socialLinks: this.schemas.json.optional()
    }),

    connectionRequest: Joi.object({
      userId: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
    }),

    connectionMessage: Joi.object({
      message: Joi.string().max(500).optional()
    }),

    connectionRemove: Joi.object({
      userId: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
    }),

    messageThread: Joi.object({
      userId: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
    }),

    sendMessage: Joi.object({
      receiverId: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
      content: Joi.string().min(1).max(5000).required(),
      messageType: Joi.string().valid('TEXT', 'IMAGE', 'FILE').default('TEXT'),
      attachments: Joi.array().items(Joi.string()).max(5).optional()
    }),

    updatePreferences: Joi.object({
      emailNotifications: Joi.boolean().optional(),
      smsNotifications: Joi.boolean().optional(),
      pushNotifications: Joi.boolean().optional(),
      marketingEmails: Joi.boolean().optional(),
      language: Joi.string().optional(),
      timezone: Joi.string().optional(),
      privacy: Joi.object({
        profileVisibility: Joi.string().valid('PUBLIC', 'CONNECTIONS', 'PRIVATE').optional(),
        showEmail: Joi.boolean().optional(),
        showPhone: Joi.boolean().optional()
      }).optional()
    }),

    deactivate: Joi.object({
      reason: Joi.string().max(500).required()
    }),

    adminUpdate: Joi.object({
      role: Joi.string().valid('ATTENDEE', 'EXHIBITOR', 'SPEAKER', 'ORGANIZER', 'ADMIN', 'MODERATOR', 'VOLUNTEER').optional(),
      status: Joi.string().valid('ACTIVE', 'INACTIVE', 'SUSPENDED').optional(),
      isActive: Joi.boolean().optional()
    }),

    bulkNotify: Joi.object({
      users: Joi.array().items(Joi.string().pattern(/^c[a-z0-9]{24}$/)).min(1).required(),
      title: Joi.string().min(1).max(200).required(),
      message: Joi.string().min(1).max(1000).required(),
      type: Joi.string().required(),
      channel: Joi.string().valid('EMAIL', 'SMS', 'PUSH', 'IN_APP', 'ALL').default('IN_APP')
    }),

    bulkUpdateRole: Joi.object({
      users: Joi.array().items(Joi.string().pattern(/^c[a-z0-9]{24}$/)).min(1).required(),
      role: Joi.string().valid('ATTENDEE', 'EXHIBITOR', 'SPEAKER', 'ORGANIZER', 'ADMIN', 'MODERATOR', 'VOLUNTEER').required()
    })
  };

  event = {
    create: Joi.object({
      title: Joi.string().min(1).max(200).required(),
      description: Joi.string().min(1).max(5000).required(),
      excerpt: Joi.string().max(500).optional(),
      startDate: Joi.date().iso().greater('now').required(),
      endDate: Joi.date().iso().greater(Joi.ref('startDate')).required(),
      venue: Joi.string().max(200).required(),
      address: Joi.string().max(500).optional(),
      city: Joi.string().max(100).required(),
      state: Joi.string().max(100).optional(),
      country: Joi.string().max(100).required(),
      timezone: Joi.string().default('UTC'),
      capacity: Joi.number().integer().min(1).required(),
      isPublic: Joi.boolean().default(true),
      isVirtual: Joi.boolean().default(false),
      virtualUrl: Joi.string().uri().when('isVirtual', {
        is: true,
        then: Joi.required(),
        otherwise: Joi.optional()
      }),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      categories: Joi.array().items(Joi.string().max(50)).max(10).optional()
    }),

    update: Joi.object({
      title: Joi.string().min(1).max(200).optional(),
      description: Joi.string().min(1).max(5000).optional(),
      excerpt: Joi.string().max(500).optional(),
      startDate: Joi.date().iso().greater('now').optional(),
      endDate: Joi.date().iso().greater(Joi.ref('startDate')).optional(),
      venue: Joi.string().max(200).optional(),
      address: Joi.string().max(500).optional(),
      city: Joi.string().max(100).optional(),
      state: Joi.string().max(100).optional(),
      country: Joi.string().max(100).optional(),
      timezone: Joi.string().optional(),
      capacity: Joi.number().integer().min(1).optional(),
      isPublic: Joi.boolean().optional(),
      isVirtual: Joi.boolean().optional(),
      virtualUrl: Joi.string().uri().optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(20).optional(),
      categories: Joi.array().items(Joi.string().max(50)).max(10).optional()
    })
  };

  booking = {
    create: Joi.object({
      ticketId: this.schemas.id,
      quantity: Joi.number().integer().min(1).max(10).required(),
      attendees: Joi.array().items(
        Joi.object({
          firstName: Joi.string().min(1).max(50).required(),
          lastName: Joi.string().min(1).max(50).required(),
          email: this.schemas.email,
          company: Joi.string().max(100).optional(),
          jobTitle: Joi.string().max(100).optional()
        })
      ).min(1).required().custom(this.validateAttendees, 'Attendees validation')
    }),

    confirm: Joi.object({
      paymentMethod: Joi.string().valid('STRIPE', 'PAYPAL', 'BANK_TRANSFER', 'CREDIT_CARD', 'DEBIT_CARD', 'CRYPTO').required(),
      paymentData: Joi.object().required()
    }),

    cancel: Joi.object({
      reason: Joi.string().max(500).required()
    }),

    checkIn: Joi.object({
      attendeeEmail: Joi.string().email().optional()
    }),

    eventBookings: Joi.object({
      eventId: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
    }),

    waitlist: Joi.object({
      eventId: Joi.string().pattern(/^c[a-z0-9]{24}$/).required(),
    }),

    waitlistAdd: Joi.object({
      ticketId: Joi.string().pattern(/^c[a-z0-9]{24}$/).optional()
    }),

    refund: Joi.object({
      reason: Joi.string().max(500).required(),
      amount: Joi.number().min(0).optional(),
      refundFullAmount: Joi.boolean().default(true)
    }),

    adminUpdate: Joi.object({
      status: Joi.string().valid('PENDING', 'CONFIRMED', 'CANCELLED', 'CHECKED_IN', 'REFUNDED', 'EXPIRED').optional(),
      quantity: Joi.number().integer().min(1).optional(),
      notes: Joi.string().max(1000).optional()
    })
  };

  webhook = {
    create: Joi.object({
      name: Joi.string().min(1).max(100).required(),
      url: Joi.string().uri().required(),
      events: Joi.array().items(Joi.string()).min(1).required(),
      secret: Joi.string().min(10).optional(),
      isActive: Joi.boolean().default(true)
    }),

    update: Joi.object({
      name: Joi.string().min(1).max(100).optional(),
      url: Joi.string().uri().optional(),
      events: Joi.array().items(Joi.string()).min(1).optional(),
      secret: Joi.string().min(10).optional(),
      isActive: Joi.boolean().optional()
    }),

    simulate: Joi.object({
      event: Joi.string().required()
    }),

    simulateData: Joi.object({
      data: Joi.object().optional()
    }),

    paypal: Joi.object({
      event_type: Joi.string().required(),
      resource: Joi.object().required()
    }),

    twilio: Joi.object({
      MessageSid: Joi.string().required(),
      Body: Joi.string().required()
    })
  };

  session = {
    create: Joi.object({
      title: Joi.string().min(1).max(200).required(),
      description: Joi.string().min(1).max(2000).required(),
      type: Joi.string().valid('KEYNOTE', 'WORKSHOP', 'PANEL', 'BREAKOUT', 'NETWORKING', 'LIGHTNING_TALK').required(),
      startTime: Joi.date().iso().required(),
      endTime: Joi.date().iso().greater(Joi.ref('startTime')).required(),
      capacity: Joi.number().integer().min(1).optional(),
      location: Joi.string().max(100).optional(),
      room: Joi.string().max(50).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
    }),

    update: Joi.object({
      title: Joi.string().min(1).max(200).optional(),
      description: Joi.string().min(1).max(2000).optional(),
      type: Joi.string().valid('KEYNOTE', 'WORKSHOP', 'PANEL', 'BREAKOUT', 'NETWORKING', 'LIGHTNING_TALK').optional(),
      startTime: Joi.date().iso().optional(),
      endTime: Joi.date().iso().greater(Joi.ref('startTime')).optional(),
      capacity: Joi.number().integer().min(1).optional(),
      location: Joi.string().max(100).optional(),
      room: Joi.string().max(50).optional(),
      tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
    })
  };

  ticket = {
    create: Joi.object({
      name: Joi.string().min(1).max(100).required(),
      type: Joi.string().valid('STANDARD', 'VIP', 'EARLY_BIRD', 'GROUP', 'STUDENT', 'SPEAKER', 'SPONSOR').required(),
      price: Joi.number().min(0).required(),
      quantity: Joi.number().integer().min(1).required(),
      description: Joi.string().max(500).optional(),
      benefits: Joi.array().items(Joi.string().max(100)).max(10).optional(),
      startSale: Joi.date().iso().optional(),
      endSale: Joi.date().iso().greater(Joi.ref('startSale')).optional(),
      maxPerOrder: Joi.number().integer().min(1).max(20).optional()
    }),

    update: Joi.object({
      name: Joi.string().min(1).max(100).optional(),
      type: Joi.string().valid('STANDARD', 'VIP', 'EARLY_BIRD', 'GROUP', 'STUDENT', 'SPEAKER', 'SPONSOR').optional(),
      price: Joi.number().min(0).optional(),
      quantity: Joi.number().integer().min(0).optional(),
      description: Joi.string().max(500).optional(),
      benefits: Joi.array().items(Joi.string().max(100)).max(10).optional(),
      startSale: Joi.date().iso().optional(),
      endSale: Joi.date().iso().greater(Joi.ref('startSale')).optional(),
      maxPerOrder: Joi.number().integer().min(1).max(20).optional()
    })
  };

  feedback = {
    create: Joi.object({
      rating: Joi.number().integer().min(1).max(5).required(),
      comment: Joi.string().max(1000).optional(),
      isAnonymous: Joi.boolean().default(false)
    })
  };

  question = {
    create: Joi.object({
      question: Joi.string().min(1).max(500).required(),
      isAnonymous: Joi.boolean().default(false)
    }),

    answer: Joi.object({
      answer: Joi.string().min(1).max(1000).required()
    })
  };

  // Custom validation methods
  validateAttendees(value, helpers) {
    const emails = value.map(attendee => attendee.email);
    const uniqueEmails = new Set(emails);

    if (emails.length !== uniqueEmails.size) {
      return helpers.error('any.invalid', {
        message: 'Duplicate email addresses in attendees'
      });
    }

    return value;
  }

  // Sanitization methods
  sanitizeInput(input) {
    if (typeof input === 'string') {
      return SecurityUtils.sanitizeInput(input);
    }
    return input;
  }

  sanitizeObject(obj) {
    const sanitized = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = this.sanitizeInput(value);
    }
    return sanitized;
  }

  // Validation middleware helper
  validate(schema, property = 'body') {
    return (req, res, next) => {
      const { error, value } = schema.validate(req[property], {
        abortEarly: false,
        stripUnknown: true,
        allowUnknown: true
      });

      if (error) {
        const errors = error.details.map(detail => ({
          field: detail.path.join('.'),
          message: detail.message,
          type: detail.type
        }));

        return res.status(400).json({
          success: false,
          error: 'Validation failed',
          details: errors
        });
      }

      // Sanitize the validated data
      req[property] = this.sanitizeObject(value);
      next();
    };
  }
}

module.exports = new ValidationMiddleware();