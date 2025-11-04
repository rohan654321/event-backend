// src/routes/auth.routes.js
const express = require('express');
const authController = require('../controllers/auth.controller');
const validation = require('../middleware/validation');

const router = express.Router();

// Public routes
router.post(
  '/register',
  validation.validateBody(validation.auth.register),
  authController.register
);

router.post(
  '/login',
  validation.validateBody(validation.auth.login),
  authController.login
);

router.post(
  '/refresh-token',
  validation.validateBody(validation.auth.refresh),
  authController.refreshToken
);

router.post(
  '/forgot-password',
  validation.validateBody(validation.auth.forgotPassword),
  authController.forgotPassword
);

router.post(
  '/reset-password',
  validation.validateBody(validation.auth.resetPassword),
  authController.resetPassword
);

router.post(
  '/verify-email',
  validation.validateBody(validation.auth.verifyEmail),
  authController.verifyEmail
);

// Protected routes
router.post('/logout', authController.logout);
router.post('/logout-all', authController.logoutAll);
router.post('/change-password', authController.changePassword);
router.post('/resend-verification', authController.resendVerification);
router.get('/profile', authController.getProfile);
router.put('/profile', authController.updateProfile);
router.put('/attendee-profile', authController.updateAttendeeProfile);
router.get('/login-history', authController.getLoginHistory);

module.exports = router;