// src/routes/webhook.routes.js
const express = require('express');
const webhookController = require('../controllers/webhook.controller');
const validation = require('../middleware/validation');
const auth = require('../middleware/auth');
const { webhookAuth } = require('../middleware/webhookAuth');

const router = express.Router();

// Webhook verification and processing
router.post(
  '/stripe',
  express.raw({ type: 'application/json' }),
  webhookController.handleStripeWebhook
);

router.post(
  '/paypal',
  validation.validateBody(validation.webhook.paypal),
  webhookController.handlePaypalWebhook
);

router.post(
  '/twilio',
  validation.validateBody(validation.webhook.twilio),
  webhookController.handleTwilioWebhook
);

// Custom webhook management (protected routes)
router.post(
  '/',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  validation.validateBody(validation.webhook.create),
  webhookController.createWebhook
);

router.get(
  '/',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  webhookController.getWebhooks
);

router.get(
  '/:id',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  validation.validateParams(validation.schemas.id),
  webhookController.getWebhook
);

router.put(
  '/:id',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  validation.validateParams(validation.schemas.id),
  validation.validateBody(validation.webhook.update),
  webhookController.updateWebhook
);

router.delete(
  '/:id',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  validation.validateParams(validation.schemas.id),
  webhookController.deleteWebhook
);

router.post(
  '/:id/test',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  validation.validateParams(validation.schemas.id),
  webhookController.testWebhook
);

router.get(
  '/:id/logs',
  auth.authenticate,
  auth.authorize(['ADMIN', 'ORGANIZER']),
  validation.validateParams(validation.schemas.id),
  webhookController.getWebhookLogs
);

// Webhook event simulation (for testing)
router.post(
  '/simulate/:event',
  auth.authenticate,
  auth.authorize(['ADMIN']),
  validation.validateParams(validation.webhook.simulate),
  validation.validateBody(validation.webhook.simulateData),
  webhookController.simulateWebhookEvent
);

module.exports = router;