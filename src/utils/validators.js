// src/utils/validators.js
const Joi = require('joi');
const { SecurityUtils } = require('./security');

class Validators {
  // Common validation schemas
  schemas = {
    id: Joi.string().cuid().required(),
    email: Joi.string().email().required().custom(this.validateEmail, 'Email validation'),
    password: Joi.string().min(8).max(100).required().custom(this.validatePassword, 'Password validation'),
    phone: Joi.string().pattern(/^\+?[\d\s-()]+$/).custom(this.validatePhone, 'Phone validation'),
    url: Joi.string().uri(),
    date: Joi.date().iso(),
    json: Joi.alternatives().try(Joi.object(), Joi.array()),
    pagination: Joi.object({
      page: Joi.number().integer().min(1).default(1),
      limit: Joi.number().integer().min(1).max(100).default(20),
      sort: Joi.string(),
      order: Joi.string().valid('asc', 'desc').default('desc')
    })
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

  // Auth validations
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

  // User validations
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
    })
  };

  // Event validations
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

  // Ticket validations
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

  // Booking validations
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
    })
  };

  // Session validations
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

  // Feedback validations
  feedback = {
    create: Joi.object({
      rating: Joi.number().integer().min(1).max(5).required(),
      comment: Joi.string().max(1000).optional(),
      isAnonymous: Joi.boolean().default(false)
    })
  };

  // Question validations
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

module.exports = new Validators();