// src/middleware/webhookAuth.js
const crypto = require('crypto');
const config = require('../config');
const logger = require('../utils/logger');

class WebhookAuth {
  // Verify Stripe webhook signature
  verifyStripeSignature(req, res, next) {
    const signature = req.headers['stripe-signature'];
    
    if (!signature) {
      return res.status(401).json({
        success: false,
        error: 'Missing Stripe signature'
      });
    }

    try {
      const event = require('stripe').webhooks.constructEvent(
        req.body,
        signature,
        process.env.STRIPE_WEBHOOK_SECRET
      );
      
      req.webhookEvent = event;
      next();
    } catch (err) {
      logger.error('Stripe webhook signature verification failed:', err);
      return res.status(400).json({
        success: false,
        error: 'Invalid webhook signature'
      });
    }
  }

  // Verify custom webhook signature
  verifyWebhookSignature(req, res, next) {
    const signature = req.headers['x-webhook-signature'];
    const webhookId = req.params.id || req.body.webhookId;

    if (!signature) {
      return res.status(401).json({
        success: false,
        error: 'Missing webhook signature'
      });
    }

    // In a real implementation, you would verify against stored webhook secret
    const isValid = this.verifyHMACSignature(req.body, signature, webhookId);
    
    if (!isValid) {
      return res.status(401).json({
        success: false,
        error: 'Invalid webhook signature'
      });
    }

    next();
  }

  verifyHMACSignature(payload, signature, webhookId) {
    // Implementation would retrieve webhook secret from database
    // and verify HMAC signature
    return true; // Simplified for example
  }

  // Webhook rate limiting
  webhookRateLimit = require('express-rate-limit')({
    windowMs: 60 * 1000, // 1 minute
    max: 100, // 100 webhooks per minute per IP
    message: {
      success: false,
      error: 'Too many webhook requests'
    },
    keyGenerator: (req) => {
      return req.headers['x-forwarded-for'] || req.connection.remoteAddress;
    }
  });
}

module.exports = new WebhookAuth();