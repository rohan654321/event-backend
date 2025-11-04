// src/controllers/base.controller.js
const logger = require('../utils/logger');

class BaseController {
  constructor(service) {
    this.service = service;
  }

  success(res, data, message = 'Success', statusCode = 200) {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
      timestamp: new Date().toISOString()
    });
  }

  error(res, message = 'Error', statusCode = 500, details = null) {
    logger.error(`Controller Error [${statusCode}]:`, message, details);

    return res.status(statusCode).json({
      success: false,
      message,
      details,
      timestamp: new Date().toISOString()
    });
  }

  created(res, data, message = 'Created successfully') {
    return this.success(res, data, message, 201);
  }

  notFound(res, message = 'Resource not found') {
    return this.error(res, message, 404);
  }

  badRequest(res, message = 'Bad request', details = null) {
    return this.error(res, message, 400, details);
  }

  unauthorized(res, message = 'Unauthorized') {
    return this.error(res, message, 401);
  }

  forbidden(res, message = 'Forbidden') {
    return this.error(res, message, 403);
  }

  conflict(res, message = 'Conflict', details = null) {
    return this.error(res, message, 409, details);
  }

  handleAsync(fn) {
    return (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  }
}

module.exports = BaseController;