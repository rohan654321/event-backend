// src/controllers/auth.controller.js
const BaseController = require('./base.controller');
const authService = require('../services/auth.service');
const userService = require('../services/user.service');
const validation = require('../middleware/validation');
const auth = require('../middleware/auth');
const logger = require('../utils/logger');

class AuthController extends BaseController {
  constructor() {
    super(authService);
  }

  register = this.handleAsync(async (req, res) => {
    const userData = req.body;

    // Check if user already exists
    const existingUser = await userService.findByEmail(userData.email);
    if (existingUser) {
      return this.conflict(res, 'User already exists with this email');
    }

    const result = await this.service.register(userData);
    
    this.created(res, result, 'User registered successfully');
  });

  login = this.handleAsync(async (req, res) => {
    const { email, password } = req.body;

    const result = await this.service.login(email, password, {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    this.success(res, result, 'Login successful');
  });

  refreshToken = this.handleAsync(async (req, res) => {
    const { refreshToken } = req.body;

    const result = await this.service.refreshToken(refreshToken, {
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    this.success(res, result, 'Token refreshed successfully');
  });

  logout = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { refreshToken } = req.body;
      
      await this.service.logout(req.user.id, refreshToken, {
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      this.success(res, null, 'Logged out successfully');
    })
  ];

  logoutAll = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      await this.service.logoutAll(req.user.id, {
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      });

      this.success(res, null, 'Logged out from all devices');
    })
  ];

  changePassword = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { currentPassword, newPassword } = req.body;

      await this.service.changePassword(
        req.user.id, 
        currentPassword, 
        newPassword,
        {
          ipAddress: req.ip,
          userAgent: req.get('User-Agent')
        }
      );

      this.success(res, null, 'Password changed successfully');
    })
  ];

  forgotPassword = this.handleAsync(async (req, res) => {
    const { email } = req.body;

    await this.service.forgotPassword(email);

    this.success(res, null, 'Password reset instructions sent to your email');
  });

  resetPassword = this.handleAsync(async (req, res) => {
    const { token, newPassword } = req.body;

    await this.service.resetPassword(token, newPassword);

    this.success(res, null, 'Password reset successfully');
  });

  verifyEmail = this.handleAsync(async (req, res) => {
    const { token } = req.body;

    await this.service.verifyEmail(token);

    this.success(res, null, 'Email verified successfully');
  });

  resendVerification = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      await this.service.resendVerification(req.user.id);

      this.success(res, null, 'Verification email sent');
    })
  ];

  getProfile = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const user = await userService.findById(req.user.id, {
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      this.success(res, user);
    })
  ];

  updateProfile = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const updatedUser = await userService.updateUserProfile(req.user.id, req.body);

      this.success(res, updatedUser, 'Profile updated successfully');
    })
  ];

  updateAttendeeProfile = [
    auth.authenticate,
    validation.validateBody(validation.user.updateAttendeeProfile),
    this.handleAsync(async (req, res) => {
      const updatedUser = await userService.updateAttendeeProfile(req.user.id, req.body);

      this.success(res, updatedUser, 'Attendee profile updated successfully');
    })
  ];

  getLoginHistory = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { page = 1, limit = 20 } = req.query;

      const history = await this.service.getLoginHistory(req.user.id, {
        page: parseInt(page),
        limit: parseInt(limit)
      });

      this.success(res, history);
    })
  ];
}

module.exports = new AuthController();