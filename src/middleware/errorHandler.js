// src/middleware/errorHandler.js
const config = require('../config');
const logger = require('../utils/logger');
const { SecurityLog } = require('../utils/security');

class ErrorHandler {
  // Development error handler - with stack traces
  developmentError(err, req, res) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
      stack: err.stack,
      details: err.details || null,
      timestamp: new Date().toISOString()
    });
  }

  // Production error handler - no stack traces
  productionError(err, req, res) {
    // Operational, trusted error: send message to client
    if (err.isOperational) {
      return res.status(err.statusCode || 500).json({
        success: false,
        error: err.message,
        details: err.details || null,
        timestamp: new Date().toISOString()
      });
    }

    // Programming or other unknown error: don't leak error details
    logger.error('UNEXPECTED ERROR:', err);

    return res.status(500).json({
      success: false,
      error: 'Something went wrong!',
      timestamp: new Date().toISOString()
    });
  }

  // Main error handling middleware
  handleError = (err, req, res, next) => {
    err.statusCode = err.statusCode || 500;
    err.status = err.status || 'error';

    // Log the error
    this.logError(err, req);

    // Log security events for certain errors
    this.logSecurityEvent(err, req);

    if (config.nodeEnv === 'development') {
      this.developmentError(err, req, res);
    } else {
      this.productionError(err, req, res);
    }
  };

  // Async error wrapper
  catchAsync = (fn) => {
    return (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  };

  // Custom error classes
  createCustomError(message, statusCode, details = null) {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.isOperational = true;
    error.details = details;
    return error;
  }

  // MongoDB duplicate key error
  handleDuplicateKeyError(err) {
    const value = err.message.match(/(["'])(\\?.)*?\1/)[0];
    const message = `Duplicate field value: ${value}. Please use another value!`;
    return this.createCustomError(message, 400);
  }

  // MongoDB validation error
  handleValidationError(err) {
    const errors = Object.values(err.errors).map(el => el.message);
    const message = `Invalid input data. ${errors.join('. ')}`;
    return this.createCustomError(message, 400, errors);
  }

  // JWT errors
  handleJWTError() {
    return this.createCustomError('Invalid token. Please log in again!', 401);
  }

  handleJWTExpiredError() {
    return this.createCustomError('Your token has expired! Please log in again.', 401);
  }

  // Prisma errors
  handlePrismaError(err) {
    // Handle specific Prisma error codes
    switch (err.code) {
      case 'P2002':
        return this.handleDuplicateKeyError(err);
      case 'P2025':
        return this.createCustomError('Record not found', 404);
      case 'P2003':
        return this.createCustomError('Invalid foreign key reference', 400);
      case 'P2014':
        return this.createCustomError('Invalid ID provided', 400);
      case 'P2016':
        return this.createCustomError('Query interpretation error', 400);
      default:
        return this.createCustomError('Database error occurred', 500);
    }
  }

  // Log error with context
  logError(err, req) {
    const logContext = {
      message: err.message,
      stack: err.stack,
      url: req.originalUrl,
      method: req.method,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
      userId: req.user?.id,
      body: this.sanitizeRequestBody(req.body),
      query: req.query,
      params: req.params
    };

    if (err.statusCode >= 500) {
      logger.error('SERVER ERROR:', logContext);
    } else if (err.statusCode >= 400) {
      logger.warn('CLIENT ERROR:', logContext);
    } else {
      logger.info('APPLICATION ERROR:', logContext);
    }
  }

  // Log security events for suspicious activities
  logSecurityEvent(err, req) {
    // Log security events for authentication errors, rate limiting, etc.
    if (err.statusCode === 401 || err.statusCode === 403 || err.statusCode === 429) {
      SecurityLog.create({
        userId: req.user?.id,
        action: `ERROR_${err.statusCode}`,
        resource: req.path,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        severity: 'WARNING',
        metadata: {
          error: err.message,
          method: req.method
        }
      }).catch(logger.error);
    }
  }

  // Sanitize request body for logging (remove sensitive data)
  sanitizeRequestBody(body) {
    if (!body || typeof body !== 'object') return body;

    const sanitized = { ...body };
    const sensitiveFields = [
      'password',
      'newPassword',
      'currentPassword',
      'token',
      'refreshToken',
      'accessToken',
      'creditCard',
      'cvv',
      'ssn',
      'apiKey'
    ];

    sensitiveFields.forEach(field => {
      if (sanitized[field]) {
        sanitized[field] = '***REDACTED***';
      }
    });

    return sanitized;
  }

  // 404 handler
  handleNotFound = (req, res, next) => {
    const err = this.createCustomError(
      `Can't find ${req.originalUrl} on this server!`,
      404
    );
    next(err);
  };

  // Global unhandled rejection handler
  handleUnhandledRejection() {
    process.on('unhandledRejection', (err) => {
      logger.error('UNHANDLED REJECTION! 💥 Shutting down...');
      logger.error(err.name, err.message);
      process.exit(1);
    });
  }

  // Global uncaught exception handler
  handleUncaughtException() {
    process.on('uncaughtException', (err) => {
      logger.error('UNCAUGHT EXCEPTION! 💥 Shutting down...');
      logger.error(err.name, err.message);
      process.exit(1);
    });
  }
}

module.exports = new ErrorHandler();