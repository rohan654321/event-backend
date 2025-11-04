// src/middleware/auth.js
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../config/database');
const redis = require('../config/redis');
const logger = require('../utils/logger');
const { SecurityLog } = require('../utils/security');

class AuthMiddleware {
  // Generate JWT tokens
  generateTokens(payload) {
    const accessToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.accessExpiresIn,
      issuer: config.jwt.issuer
    });

    const refreshToken = jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.refreshExpiresIn,
      issuer: config.jwt.issuer
    });

    return { accessToken, refreshToken };
  }

  // Verify JWT token
  verifyToken(token) {
    try {
      return jwt.verify(token, config.jwt.secret);
    } catch (error) {
      throw new Error('Invalid token');
    }
  }

  // Authentication middleware
  authenticate = async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;
      
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          success: false,
          error: 'Access token required'
        });
      }

      const token = authHeader.substring(7);
      const decoded = this.verifyToken(token);

      // Check if token is blacklisted
      const isBlacklisted = await redis.get(`blacklist:${token}`);
      if (isBlacklisted) {
        return res.status(401).json({
          success: false,
          error: 'Token revoked'
        });
      }

      // Get user from database
      const user = await db.client.user.findUnique({
        where: { id: decoded.userId },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          role: true,
          status: true,
          isActive: true,
          emailVerified: true,
          twoFactorEnabled: true
        }
      });

      if (!user || !user.isActive) {
        return res.status(401).json({
          success: false,
          error: 'User not found or inactive'
        });
      }

      if (user.status !== 'ACTIVE') {
        return res.status(401).json({
          success: false,
          error: 'Account is not active'
        });
      }

      req.user = user;
      next();
    } catch (error) {
      logger.error('Authentication error:', error);
      
      await SecurityLog.create({
        action: 'AUTH_FAILURE',
        resource: 'API',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'WARNING',
        metadata: { error: error.message }
      });

      return res.status(401).json({
        success: false,
        error: 'Invalid token'
      });
    }
  };

  // Authorization middleware
  authorize = (roles = []) => {
    return async (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required'
        });
      }

      if (roles.length && !roles.includes(req.user.role)) {
        await SecurityLog.create({
          userId: req.user.id,
          action: 'UNAUTHORIZED_ACCESS',
          resource: req.path,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          severity: 'WARNING',
          metadata: { 
            requiredRoles: roles,
            userRole: req.user.role 
          }
        });

        return res.status(403).json({
          success: false,
          error: 'Insufficient permissions'
        });
      }

      next();
    };
  };

  // Optional authentication
  optionalAuth = async (req, res, next) => {
    try {
      const authHeader = req.headers.authorization;
      
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.substring(7);
        const decoded = this.verifyToken(token);
        
        const isBlacklisted = await redis.get(`blacklist:${token}`);
        if (!isBlacklisted) {
          const user = await db.client.user.findUnique({
            where: { id: decoded.userId },
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              role: true,
              status: true
            }
          });

          if (user && user.isActive && user.status === 'ACTIVE') {
            req.user = user;
          }
        }
      }
      
      next();
    } catch (error) {
      // Continue without authentication
      next();
    }
  };

  // API key authentication
  apiKeyAuth = async (req, res, next) => {
    try {
      const apiKey = req.headers['x-api-key'];
      
      if (!apiKey) {
        return res.status(401).json({
          success: false,
          error: 'API key required'
        });
      }

      // Validate API key (you might want to store these in database)
      const validApiKeys = process.env.API_KEYS?.split(',') || [];
      if (!validApiKeys.includes(apiKey)) {
        await SecurityLog.create({
          action: 'INVALID_API_KEY',
          resource: req.path,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          severity: 'WARNING'
        });

        return res.status(401).json({
          success: false,
          error: 'Invalid API key'
        });
      }

      next();
    } catch (error) {
      logger.error('API key authentication error:', error);
      return res.status(500).json({
        success: false,
        error: 'Authentication failed'
      });
    }
  };

  // Rate limiting by user
  userRateLimit = (windowMs = 900000, maxRequests = 100) => {
    return async (req, res, next) => {
      if (!req.user) {
        return next();
      }

      const key = `rate_limit:user:${req.user.id}:${req.path}`;
      const isLimited = await redis.rateLimit(key, windowMs, maxRequests);

      if (isLimited) {
        return res.status(429).json({
          success: false,
          error: 'Too many requests',
          retryAfter: Math.ceil(windowMs / 1000)
        });
      }

      next();
    };
  };
}

module.exports = new AuthMiddleware();