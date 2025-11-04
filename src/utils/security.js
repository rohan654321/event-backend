// src/utils/security.js
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../config/database');
const logger = require('./logger');

class SecurityUtils {
  // Generate secure random token
  static generateToken(length = 32) {
    return crypto.randomBytes(length).toString('hex');
  }

  // Generate verification code
  static generateVerificationCode(length = 6) {
    return crypto.randomInt(0, Math.pow(10, length)).toString().padStart(length, '0');
  }

  // Hash password
  static async hashPassword(password) {
    return await bcrypt.hash(password, config.security.bcryptRounds);
  }

  // Verify password
  static async verifyPassword(password, hash) {
    return await bcrypt.compare(password, hash);
  }

  // Generate API key
  static generateApiKey() {
    return `ek_${crypto.randomBytes(32).toString('hex')}`;
  }

  // Encrypt sensitive data
  static encrypt(text) {
    const algorithm = 'aes-256-gcm';
    const key = crypto.scryptSync(config.jwt.secret, 'salt', 32);
    const iv = crypto.randomBytes(16);
    
    const cipher = crypto.createCipher(algorithm, key);
    cipher.setAAD(Buffer.from('event-backend'));
    
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag();
    
    return {
      iv: iv.toString('hex'),
      data: encrypted,
      authTag: authTag.toString('hex')
    };
  }

  // Decrypt sensitive data
  static decrypt(encryptedData) {
    const algorithm = 'aes-256-gcm';
    const key = crypto.scryptSync(config.jwt.secret, 'salt', 32);
    const iv = Buffer.from(encryptedData.iv, 'hex');
    const authTag = Buffer.from(encryptedData.authTag, 'hex');
    
    const decipher = crypto.createDecipher(algorithm, key);
    decipher.setAAD(Buffer.from('event-backend'));
    decipher.setAuthTag(authTag);
    
    let decrypted = decipher.update(encryptedData.data, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    
    return decrypted;
  }

  // Validate email
  static validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  // Validate phone number
  static validatePhone(phone) {
    const phoneRegex = /^\+?[\d\s-()]+$/;
    return phoneRegex.test(phone) && phone.replace(/\D/g, '').length >= 10;
  }

  // Sanitize input
  static sanitizeInput(input) {
    if (typeof input === 'string') {
      return input
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#x27;')
        .replace(/\//g, '&#x2F;');
    }
    return input;
  }

  // Check password strength
  static checkPasswordStrength(password) {
    const requirements = {
      minLength: password.length >= 8,
      hasUpperCase: /[A-Z]/.test(password),
      hasLowerCase: /[a-z]/.test(password),
      hasNumbers: /\d/.test(password),
      hasSpecialChar: /[!@#$%^&*(),.?":{}|<>]/.test(password)
    };

    const score = Object.values(requirements).filter(Boolean).length;
    const strength = score >= 4 ? 'strong' : score >= 3 ? 'medium' : 'weak';

    return {
      strength,
      score,
      requirements,
      isValid: score >= 3
    };
  }

  // Generate QR code data
  static generateQRCodeData(bookingId, eventId, attendeeEmail) {
    const data = {
      bookingId,
      eventId,
      attendeeEmail,
      timestamp: Date.now(),
      checksum: this.generateChecksum(`${bookingId}${eventId}${attendeeEmail}`)
    };

    return Buffer.from(JSON.stringify(data)).toString('base64');
  }

  // Verify QR code data
  static verifyQRCodeData(qrData) {
    try {
      const data = JSON.parse(Buffer.from(qrData, 'base64').toString());
      const expectedChecksum = this.generateChecksum(`${data.bookingId}${data.eventId}${data.attendeeEmail}`);
      
      return data.checksum === expectedChecksum;
    } catch (error) {
      return false;
    }
  }

  // Generate checksum
  static generateChecksum(data) {
    return crypto.createHash('sha256').update(data + config.jwt.secret).digest('hex').substring(0, 16);
  }

  // Rate limiting key generator
  static rateLimitKeyGenerator(req) {
    return req.user ? `user:${req.user.id}` : `ip:${req.ip}`;
  }
}

// Security logging
class SecurityLog {
  static async create(logData) {
    try {
      await db.client.securityLog.create({
        data: {
          userId: logData.userId,
          action: logData.action,
          resource: logData.resource,
          resourceId: logData.resourceId,
          ipAddress: logData.ipAddress,
          userAgent: logData.userAgent,
          metadata: logData.metadata,
          severity: logData.severity || 'INFO'
        }
      });
    } catch (error) {
      logger.error('Error creating security log:', error);
    }
  }

  static async logSuspiciousActivity(activityData) {
    await this.create({
      ...activityData,
      severity: 'WARNING'
    });

    // You might want to send alerts for critical security events
    if (activityData.severity === 'CRITICAL') {
      // Send alert to security team
      logger.error('CRITICAL SECURITY EVENT:', activityData);
    }
  }
}

module.exports = {
  SecurityUtils,
  SecurityLog
};