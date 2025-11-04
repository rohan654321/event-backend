// src/middleware/rateLimit.js
const rateLimit = require('express-rate-limit');
const redis = require('../config/redis');
const config = require('../config');
const logger = require('../utils/logger');

// ✅ Custom Redis-based store (factory style)
const RedisStore = (options) => {
  return {
    incr: async (key, callback) => {
      const now = Math.floor(Date.now() / 1000);
      const window = Math.floor(now / options.windowMs) * options.windowMs;
      const redisKey = `rate_limit:${key}:${window}`;

      try {
        const current = await redis.client.incr(redisKey);
        if (current === 1) {
          await redis.client.expire(redisKey, options.windowMs / 1000);
        }

        callback(null, current);
      } catch (error) {
        callback(error);
      }
    },

    decrement: async (key) => {
      // Not implemented for this store
    },

    resetKey: async (key) => {
      // Not implemented for this store
    },
  };
};

// ✅ General rate limiter (default for most routes)
const generalLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: {
    success: false,
    error: 'Too many requests from this IP, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: RedisStore({ windowMs: config.rateLimit.windowMs }),
  keyGenerator: (req) => {
    return req.user ? `user:${req.user.id}` : `ip:${req.ip}`;
  },
  handler: (req, res) => {
    logger.warn('Rate limit exceeded', {
      ip: req.ip,
      userId: req.user?.id,
      path: req.path,
      method: req.method,
    });

    res.status(429).json({
      success: false,
      error: 'Too many requests, please try again later.',
      retryAfter: Math.ceil(config.rateLimit.windowMs / 1000),
    });
  },
});

// ✅ Strict rate limiter for login/register endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts per window
  message: {
    success: false,
    error: 'Too many authentication attempts, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: RedisStore({ windowMs: 15 * 60 * 1000 }),
  keyGenerator: (req) => `auth:${req.ip}`,
  handler: (req, res) => {
    logger.warn('Auth rate limit exceeded', {
      ip: req.ip,
      path: req.path,
      body: { email: req.body.email }, // Don't log passwords
    });

    res.status(429).json({
      success: false,
      error: 'Too many authentication attempts, please try again in 15 minutes.',
      retryAfter: 900,
    });
  },
});

// ✅ File upload limiter
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10, // 10 uploads/hour
  message: {
    success: false,
    error: 'Too many file uploads, please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: RedisStore({ windowMs: 60 * 60 * 1000 }),
  keyGenerator: (req) =>
    req.user ? `upload:${req.user.id}` : `upload:ip:${req.ip}`,
  handler: (req, res) => {
    logger.warn('Upload rate limit exceeded', {
      ip: req.ip,
      userId: req.user?.id,
    });

    res.status(429).json({
      success: false,
      error: 'Too many file uploads, please try again in an hour.',
      retryAfter: 3600,
    });
  },
});

// ✅ API key limiter (for external API access)
const apiKeyLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 req/minute
  message: {
    success: false,
    error: 'API rate limit exceeded.',
  },
  standardHeaders: true,
  legacyHeaders: false,
  store: RedisStore({ windowMs: 60 * 1000 }),
  keyGenerator: (req) => {
    const apiKey = req.headers['x-api-key'];
    return `api_key:${apiKey}`;
  },
  skip: (req) => !req.headers['x-api-key'], // Only for API-key requests
  handler: (req, res) => {
    const apiKey = req.headers['x-api-key'];
    logger.warn('API key rate limit exceeded', {
      apiKey: apiKey ? `${apiKey.substring(0, 8)}...` : 'unknown',
      path: req.path,
    });

    res.status(429).json({
      success: false,
      error: 'API rate limit exceeded, please try again in a minute.',
      retryAfter: 60,
    });
  },
});

// ✅ Role-based limiter (dynamic max based on user role)
const roleBasedLimiter = (options = {}) => {
  return rateLimit({
    windowMs: options.windowMs || config.rateLimit.windowMs,
    max: (req) => {
      if (!req.user) return options.default || 100;

      const limits = {
        ADMIN: 1000,
        ORGANIZER: 500,
        SPEAKER: 300,
        EXHIBITOR: 200,
        ATTENDEE: 100,
        default: 100,
      };

      return limits[req.user.role] || limits.default;
    },
    message: {
      success: false,
      error: 'Rate limit exceeded for your role.',
    },
    standardHeaders: true,
    legacyHeaders: false,
    store: RedisStore({ windowMs: options.windowMs || config.rateLimit.windowMs }),
    keyGenerator: (req) =>
      req.user
        ? `role:${req.user.role}:${req.user.id}`
        : `ip:${req.ip}`,
    handler: (req, res) => {
      logger.warn('Role-based rate limit exceeded', {
        ip: req.ip,
        userId: req.user?.id,
        role: req.user?.role,
        path: req.path,
      });

      res.status(429).json({
        success: false,
        error: 'Rate limit exceeded for your user role.',
        retryAfter: Math.ceil(
          (options.windowMs || config.rateLimit.windowMs) / 1000
        ),
      });
    },
  });
};

// ✅ Concurrency limiter (limits active requests per user/IP)
const createConcurrencyLimiter = (maxConcurrent = 10) => {
  const activeRequests = new Map();

  return (req, res, next) => {
    const key = req.user ? `user:${req.user.id}` : `ip:${req.ip}`;

    const current = activeRequests.get(key) || 0;
    if (current >= maxConcurrent) {
      logger.warn('Concurrent request limit exceeded', {
        ip: req.ip,
        userId: req.user?.id,
        current,
        max: maxConcurrent,
      });

      return res.status(429).json({
        success: false,
        error: 'Too many concurrent requests, please try again later.',
      });
    }

    activeRequests.set(key, current + 1);

    res.on('finish', () => {
      const current = activeRequests.get(key) || 0;
      if (current <= 1) {
        activeRequests.delete(key);
      } else {
        activeRequests.set(key, current - 1);
      }
    });

    next();
  };
};

module.exports = {
  generalLimiter,
  authLimiter,
  uploadLimiter,
  apiKeyLimiter,
  roleBasedLimiter,
  createConcurrencyLimiter,
  RedisStore,
};
