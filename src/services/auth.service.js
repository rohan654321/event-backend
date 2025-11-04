// src/services/auth.service.js
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const db = require('../config/database');
const redis = require('../config/redis');
const emailService = require('./email.service');
const userService = require('./user.service');
const { SecurityUtils, SecurityLog } = require('../utils/security');
const config = require('../config');
const logger = require('../utils/logger');

class AuthService {
  async register(userData) {
    const { email, password, firstName, lastName, role, phone, timezone, language } = userData;

    // Hash password
    const hashedPassword = await SecurityUtils.hashPassword(password);

    // Create user with transaction
    const user = await db.client.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          password: hashedPassword,
          firstName,
          lastName,
          role,
          phone,
          timezone: timezone || 'UTC',
          language: language || 'en',
          // Create profile based on role
          ...(role === 'ATTENDEE' && {
            attendeeProfile: {
              create: {}
            }
          }),
          ...(role === 'EXHIBITOR' && {
            exhibitorProfile: {
              create: { company: `${firstName}'s Company` }
            }
          }),
          ...(role === 'SPEAKER' && {
            speakerProfile: {
              create: {}
            }
          }),
          ...(role === 'ORGANIZER' && {
            organizerProfile: {
              create: { company: `${firstName}'s Organization` }
            }
          })
        },
        include: {
          attendeeProfile: true,
          exhibitorProfile: true,
          speakerProfile: true,
          organizerProfile: true
        }
      });

      // Create user stats
      await tx.userStats.create({
        data: { userId: user.id }
      });

      return user;
    });

    // Generate tokens
    const tokens = this.generateTokens(user);

    // Store refresh token
    await this.storeRefreshToken(user.id, tokens.refreshToken, {
      ipAddress: '127.0.0.1', // Will be updated in login
      userAgent: 'Registration'
    });

    // Send verification email
    await this.sendVerificationEmail(user);

    // Log security event
    await SecurityLog.create({
      userId: user.id,
      action: 'USER_REGISTERED',
      resource: 'AUTH',
      severity: 'INFO',
      metadata: { role }
    });

    // Cache user
    await redis.cacheUser(user);

    return {
      user: this.sanitizeUser(user),
      ...tokens
    };
  }

  async login(email, password, context = {}) {
    const { ipAddress, userAgent } = context;

    // Find user
    const user = await db.client.user.findUnique({
      where: { email },
      include: {
        attendeeProfile: true,
        exhibitorProfile: true,
        speakerProfile: true,
        organizerProfile: true
      }
    });

    if (!user) {
      await this.recordLoginAttempt(null, email, ipAddress, userAgent, false, 'User not found');
      throw new Error('Invalid email or password');
    }

    // Check if user is active
    if (!user.isActive || user.status !== 'ACTIVE') {
      await this.recordLoginAttempt(user.id, email, ipAddress, userAgent, false, 'Account inactive');
      throw new Error('Account is not active');
    }

    // Verify password
    const validPassword = await SecurityUtils.verifyPassword(password, user.password);
    if (!validPassword) {
      await this.recordLoginAttempt(user.id, email, ipAddress, userAgent, false, 'Invalid password');
      throw new Error('Invalid email or password');
    }

    // Check if 2FA is enabled
    if (user.twoFactorEnabled) {
      // Return partial response indicating 2FA is required
      return {
        requires2FA: true,
        userId: user.id,
        message: 'Two-factor authentication required'
      };
    }

    // Generate tokens
    const tokens = this.generateTokens(user);

    // Store refresh token
    await this.storeRefreshToken(user.id, tokens.refreshToken, {
      ipAddress,
      userAgent
    });

    // Update user last login
    await db.client.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastActiveAt: new Date()
      }
    });

    // Record successful login
    await this.recordLoginAttempt(user.id, email, ipAddress, userAgent, true);

    // Cache user
    await redis.cacheUser(user);

    return {
      user: this.sanitizeUser(user),
      ...tokens
    };
  }

  async verifyTwoFactor(userId, token, context = {}) {
    const { ipAddress, userAgent } = context;

    const user = await db.client.user.findUnique({
      where: { id: userId },
      include: {
        attendeeProfile: true,
        exhibitorProfile: true,
        speakerProfile: true,
        organizerProfile: true
      }
    });

    if (!user || !user.twoFactorEnabled || !user.twoFactorSecret) {
      throw new Error('Two-factor authentication not enabled');
    }

    // Verify 2FA token
    const verified = speakeasy.totp.verify({
      secret: user.twoFactorSecret,
      encoding: 'base32',
      token: token,
      window: 2 // Allow 2 time steps before/after for clock skew
    });

    if (!verified) {
      await this.recordLoginAttempt(userId, user.email, ipAddress, userAgent, false, 'Invalid 2FA token');
      throw new Error('Invalid two-factor authentication token');
    }

    // Generate tokens
    const tokens = this.generateTokens(user);

    // Store refresh token
    await this.storeRefreshToken(user.id, tokens.refreshToken, {
      ipAddress,
      userAgent
    });

    // Update user last login
    await db.client.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastActiveAt: new Date()
      }
    });

    // Record successful login
    await this.recordLoginAttempt(userId, user.email, ipAddress, userAgent, true);

    return {
      user: this.sanitizeUser(user),
      ...tokens
    };
  }

  async refreshToken(refreshToken, context = {}) {
    const { ipAddress, userAgent } = context;

    // Verify refresh token
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, config.jwt.secret);
    } catch (error) {
      throw new Error('Invalid refresh token');
    }

    // Check if token is blacklisted
    const isBlacklisted = await redis.get(`blacklist:${refreshToken}`);
    if (isBlacklisted) {
      throw new Error('Refresh token revoked');
    }

    // Find refresh token in database
    const storedToken = await db.client.refreshToken.findUnique({
      where: { token: refreshToken },
      include: {
        user: {
          include: {
            attendeeProfile: true,
            exhibitorProfile: true,
            speakerProfile: true,
            organizerProfile: true
          }
        }
      }
    });

    if (!storedToken || storedToken.revoked || storedToken.expiresAt < new Date()) {
      throw new Error('Invalid refresh token');
    }

    const user = storedToken.user;

    // Check if user is active
    if (!user.isActive || user.status !== 'ACTIVE') {
      throw new Error('Account is not active');
    }

    // Generate new tokens
    const tokens = this.generateTokens(user);

    // Revoke old refresh token
    await db.client.refreshToken.update({
      where: { id: storedToken.id },
      data: {
        revoked: true,
        revokedAt: new Date(),
        replacedBy: tokens.refreshToken
      }
    });

    // Store new refresh token
    await this.storeRefreshToken(user.id, tokens.refreshToken, {
      ipAddress,
      userAgent
    });

    // Update user activity
    await db.client.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() }
    });

    return {
      user: this.sanitizeUser(user),
      ...tokens
    };
  }

  async logout(userId, refreshToken, context = {}) {
    const { ipAddress, userAgent } = context;

    if (refreshToken) {
      // Revoke specific refresh token
      await db.client.refreshToken.updateMany({
        where: {
          token: refreshToken,
          userId: userId,
          revoked: false
        },
        data: {
          revoked: true,
          revokedAt: new Date()
        }
      });

      // Blacklist the refresh token
      await redis.set(`blacklist:${refreshToken}`, 'revoked', { EX: 86400 }); // 24 hours
    }

    // Log security event
    await SecurityLog.create({
      userId,
      action: 'USER_LOGGED_OUT',
      resource: 'AUTH',
      ipAddress,
      userAgent,
      severity: 'INFO'
    });
  }

  async logoutAll(userId, context = {}) {
    const { ipAddress, userAgent } = context;

    // Revoke all refresh tokens for user
    await db.client.refreshToken.updateMany({
      where: {
        userId: userId,
        revoked: false
      },
      data: {
        revoked: true,
        revokedAt: new Date()
      }
    });

    // Log security event
    await SecurityLog.create({
      userId,
      action: 'USER_LOGGED_OUT_ALL',
      resource: 'AUTH',
      ipAddress,
      userAgent,
      severity: 'INFO'
    });
  }

  async changePassword(userId, currentPassword, newPassword, context = {}) {
    const { ipAddress, userAgent } = context;

    const user = await db.client.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error('User not found');
    }

    // Verify current password
    const validPassword = await SecurityUtils.verifyPassword(currentPassword, user.password);
    if (!validPassword) {
      await SecurityLog.create({
        userId,
        action: 'PASSWORD_CHANGE_FAILED',
        resource: 'AUTH',
        ipAddress,
        userAgent,
        severity: 'WARNING',
        metadata: { reason: 'Invalid current password' }
      });
      throw new Error('Current password is incorrect');
    }

    // Check password strength
    const strength = SecurityUtils.checkPasswordStrength(newPassword);
    if (!strength.isValid) {
      throw new Error('New password does not meet security requirements');
    }

    // Hash new password
    const hashedPassword = await SecurityUtils.hashPassword(newPassword);

    // Update password
    await db.client.user.update({
      where: { id: userId },
      data: { password: hashedPassword }
    });

    // Revoke all existing refresh tokens (force logout from all devices)
    await db.client.refreshToken.updateMany({
      where: { userId: userId },
      data: { revoked: true, revokedAt: new Date() }
    });

    // Send password change notification
    await emailService.sendTemplate({
      to: user.email,
      subject: 'Password Changed Successfully',
      template: 'password_changed',
      data: {
        name: `${user.firstName} ${user.lastName}`,
        actionUrl: '/login'
      }
    });

    // Log security event
    await SecurityLog.create({
      userId,
      action: 'PASSWORD_CHANGED',
      resource: 'AUTH',
      ipAddress,
      userAgent,
      severity: 'INFO'
    });

    // Invalidate user cache
    await redis.invalidateUser(userId);
  }

  async forgotPassword(email) {
    const user = await db.client.user.findUnique({ where: { email } });
    if (!user) {
      // Don't reveal whether email exists
      return;
    }

    // Generate reset token
    const resetToken = SecurityUtils.generateToken(32);
    const resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    // Store reset token in Redis
    await redis.set(`password_reset:${resetToken}`, user.id, { EX: 3600 });

    // Send reset email
    await emailService.sendTemplate({
      to: user.email,
      subject: 'Reset Your Password',
      template: 'password_reset',
      data: {
        name: `${user.firstName} ${user.lastName}`,
        resetUrl: `${config.baseUrl}/reset-password?token=${resetToken}`,
        expiryHours: 1
      }
    });

    // Log security event
    await SecurityLog.create({
      userId: user.id,
      action: 'PASSWORD_RESET_REQUESTED',
      resource: 'AUTH',
      severity: 'INFO'
    });
  }

  async resetPassword(token, newPassword) {
    // Get user ID from Redis
    const userId = await redis.get(`password_reset:${token}`);
    if (!userId) {
      throw new Error('Invalid or expired reset token');
    }

    const user = await db.client.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error('User not found');
    }

    // Check password strength
    const strength = SecurityUtils.checkPasswordStrength(newPassword);
    if (!strength.isValid) {
      throw new Error('Password does not meet security requirements');
    }

    // Hash new password
    const hashedPassword = await SecurityUtils.hashPassword(newPassword);

    // Update password
    await db.client.user.update({
      where: { id: userId },
      data: { password: hashedPassword }
    });

    // Revoke all existing refresh tokens
    await db.client.refreshToken.updateMany({
      where: { userId: userId },
      data: { revoked: true, revokedAt: new Date() }
    });

    // Delete used reset token
    await redis.del(`password_reset:${token}`);

    // Send confirmation email
    await emailService.sendTemplate({
      to: user.email,
      subject: 'Password Reset Successful',
      template: 'password_reset_success',
      data: {
        name: `${user.firstName} ${user.lastName}`,
        actionUrl: '/login'
      }
    });

    // Log security event
    await SecurityLog.create({
      userId: user.id,
      action: 'PASSWORD_RESET_COMPLETED',
      resource: 'AUTH',
      severity: 'INFO'
    });

    // Invalidate user cache
    await redis.invalidateUser(userId);
  }

  async verifyEmail(token) {
    // Get user ID from Redis
    const userId = await redis.get(`email_verify:${token}`);
    if (!userId) {
      throw new Error('Invalid or expired verification token');
    }

    // Update user email verification status
    await db.client.user.update({
      where: { id: userId },
      data: { emailVerified: true }
    });

    // Delete used verification token
    await redis.del(`email_verify:${token}`);

    // Get user for logging
    const user = await db.client.user.findUnique({ where: { id: userId } });

    // Log security event
    await SecurityLog.create({
      userId,
      action: 'EMAIL_VERIFIED',
      resource: 'AUTH',
      severity: 'INFO'
    });

    // Invalidate user cache
    await redis.invalidateUser(userId);
  }

  async resendVerification(userId) {
    const user = await db.client.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error('User not found');
    }

    if (user.emailVerified) {
      throw new Error('Email already verified');
    }

    await this.sendVerificationEmail(user);
  }

  async enableTwoFactor(userId) {
    const user = await db.client.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error('User not found');
    }

    // Generate 2FA secret
    const secret = speakeasy.generateSecret({
      name: `EventHub (${user.email})`,
      issuer: 'EventHub'
    });

    // Generate QR code
    const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url);

    // Store secret temporarily (user hasn't verified yet)
    await redis.set(`2fa_setup:${userId}`, secret.base32, { EX: 600 }); // 10 minutes

    return {
      secret: secret.base32,
      qrCodeUrl,
      manualEntryCode: secret.otpauth_url
    };
  }

  async verifyTwoFactor(userId, token) {
    // Get stored secret
    const secret = await redis.get(`2fa_setup:${userId}`);
    if (!secret) {
      throw new Error('Two-factor setup session expired');
    }

    // Verify token
    const verified = speakeasy.totp.verify({
      secret: secret,
      encoding: 'base32',
      token: token,
      window: 2
    });

    if (!verified) {
      throw new Error('Invalid verification code');
    }

    // Enable 2FA for user
    await db.client.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: true,
        twoFactorSecret: secret
      }
    });

    // Clean up temporary storage
    await redis.del(`2fa_setup:${userId}`);

    // Log security event
    await SecurityLog.create({
      userId,
      action: '2FA_ENABLED',
      resource: 'AUTH',
      severity: 'INFO'
    });

    // Invalidate user cache
    await redis.invalidateUser(userId);
  }

  async disableTwoFactor(userId) {
    await db.client.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null
      }
    });

    // Log security event
    await SecurityLog.create({
      userId,
      action: '2FA_DISABLED',
      resource: 'AUTH',
      severity: 'INFO'
    });

    // Invalidate user cache
    await redis.invalidateUser(userId);
  }

  // Helper methods
  generateTokens(user) {
    const payload = {
      userId: user.id,
      email: user.email,
      role: user.role
    };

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

  async storeRefreshToken(userId, refreshToken, context = {}) {
    const { ipAddress, userAgent } = context;

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 days

    await db.client.refreshToken.create({
      data: {
        userId,
        token: refreshToken,
        expiresAt,
        ipAddress,
        userAgent
      }
    });
  }

  async recordLoginAttempt(userId, email, ipAddress, userAgent, success, reason = null) {
    await userService.recordLogin(userId, ipAddress, userAgent, success, reason);

    if (!success) {
      await SecurityLog.create({
        userId,
        action: 'LOGIN_FAILED',
        resource: 'AUTH',
        ipAddress,
        userAgent,
        severity: 'WARNING',
        metadata: { email, reason }
      });
    }
  }

  async sendVerificationEmail(user) {
    const verificationToken = SecurityUtils.generateToken(32);
    
    // Store verification token in Redis (1 hour expiry)
    await redis.set(`email_verify:${verificationToken}`, user.id, { EX: 3600 });

    await emailService.sendTemplate({
      to: user.email,
      subject: 'Verify Your Email Address',
      template: 'email_verification',
      data: {
        name: `${user.firstName} ${user.lastName}`,
        verificationUrl: `${config.baseUrl}/verify-email?token=${verificationToken}`
      }
    });
  }

  sanitizeUser(user) {
    const { password, twoFactorSecret, ...sanitizedUser } = user;
    return sanitizedUser;
  }

  async getLoginHistory(userId, options = {}) {
    const { page = 1, limit = 20 } = options;
    const skip = (page - 1) * limit;

    const [history, total] = await Promise.all([
      db.client.loginHistory.findMany({
        where: { userId },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' }
      }),
      db.client.loginHistory.count({ where: { userId } })
    ]);

    return {
      data: history,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }
}

module.exports = new AuthService();