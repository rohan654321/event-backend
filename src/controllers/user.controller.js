// src/controllers/user.controller.js
const BaseController = require('./base.controller');
const userService = require('../services/user.service');
const auth = require('../middleware/auth');
const cache = require('../middleware/cache');
const logger = require('../utils/logger');

class UserController extends BaseController {
  constructor() {
    super(userService);
  }

  getUsers = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    cache.cache(300),
    this.handleAsync(async (req, res) => {
      const { page = 1, limit = 20, role, status, search } = req.query;

      const result = await this.service.searchUsers(search || '', {
        page: parseInt(page),
        limit: parseInt(limit),
        role,
        status,
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      this.success(res, result);
    })
  ];

  getUser = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;

      const user = await this.service.findById(id, {
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      if (!user) {
        return this.notFound(res, 'User not found');
      }

      // Users can only view their own profile or admins can view any
      if (req.user.id !== id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view this user');
      }

      this.success(res, user);
    })
  ];

  getUserStats = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;

      // Users can only view their own stats or admins can view any
      if (req.user.id !== id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view these stats');
      }

      const stats = await this.service.getUserStats(id);
      this.success(res, stats);
    })
  ];

  updateUser = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      
      const user = await this.service.findById(id);
      if (!user) {
        return this.notFound(res, 'User not found');
      }

      const updatedUser = await this.service.update(id, req.body, {
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      this.success(res, updatedUser, 'User updated successfully');
    })
  ];

  deactivateUser = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      const { reason } = req.body;

      const user = await this.service.findById(id);
      if (!user) {
        return this.notFound(res, 'User not found');
      }

      const deactivatedUser = await this.service.deactivateUser(id, reason);
      this.success(res, deactivatedUser, 'User deactivated successfully');
    })
  ];

  activateUser = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;

      const user = await this.service.findById(id);
      if (!user) {
        return this.notFound(res, 'User not found');
      }

      const activatedUser = await this.service.update(id, {
        status: 'ACTIVE',
        isActive: true
      });

      this.success(res, activatedUser, 'User activated successfully');
    })
  ];

  getConnections = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { page = 1, limit = 50, status } = req.query;

      const connections = await this.service.getUserConnections(req.user.id, {
        page: parseInt(page),
        limit: parseInt(limit),
        status
      });

      this.success(res, connections);
    })
  ];

  searchUsers = [
    auth.authenticate,
    cache.cache(300),
    this.handleAsync(async (req, res) => {
      const { q: query, page = 1, limit = 20, role } = req.query;

      if (!query || query.length < 2) {
        return this.badRequest(res, 'Search query must be at least 2 characters long');
      }

      const result = await this.service.searchUsers(query, {
        page: parseInt(page),
        limit: parseInt(limit),
        role,
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      this.success(res, result);
    })
  ];
}

module.exports = new UserController();