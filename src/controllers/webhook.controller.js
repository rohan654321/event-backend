// src/controllers/webhook.controller.js
const BaseController = require('./base.controller');
const webhookService = require('../services/webhook.service');
const logger = require('../utils/logger');

class WebhookController extends BaseController {
  constructor() {
    super(webhookService);
  }

  handleStripeWebhook = this.handleAsync(async (req, res) => {
    const event = req.webhookEvent;

    try {
      await this.service.processStripeWebhook(event);
      
      // Return success response to Stripe
      res.json({ received: true });
    } catch (error) {
      logger.error('Error processing Stripe webhook:', error);
      res.status(400).json({ received: false });
    }
  });

  handlePaypalWebhook = this.handleAsync(async (req, res) => {
    const event = req.body;

    await this.service.processPaypalWebhook(event);
    
    this.success(res, null, 'Webhook processed successfully');
  });

  handleTwilioWebhook = this.handleAsync(async (req, res) => {
    const message = req.body;

    await this.service.processTwilioWebhook(message);
    
    this.success(res, null, 'SMS webhook processed successfully');
  });

  createWebhook = this.handleAsync(async (req, res) => {
    const webhookData = {
      ...req.body,
      userId: req.user.id
    };

    const webhook = await this.service.createWebhook(webhookData);
    
    this.created(res, webhook, 'Webhook created successfully');
  });

  getWebhooks = this.handleAsync(async (req, res) => {
    const { page = 1, limit = 20 } = req.query;

    const webhooks = await this.service.getUserWebhooks(req.user.id, {
      page: parseInt(page),
      limit: parseInt(limit)
    });

    this.success(res, webhooks);
  });

  getWebhook = this.handleAsync(async (req, res) => {
    const { id } = req.params;

    const webhook = await this.service.getWebhook(id, req.user.id);

    if (!webhook) {
      return this.notFound(res, 'Webhook not found');
    }

    this.success(res, webhook);
  });

  updateWebhook = this.handleAsync(async (req, res) => {
    const { id } = req.params;

    const webhook = await this.service.updateWebhook(id, req.body, req.user.id);

    this.success(res, webhook, 'Webhook updated successfully');
  });

  deleteWebhook = this.handleAsync(async (req, res) => {
    const { id } = req.params;

    await this.service.deleteWebhook(id, req.user.id);

    this.success(res, null, 'Webhook deleted successfully');
  });

  testWebhook = this.handleAsync(async (req, res) => {
    const { id } = req.params;

    const result = await this.service.testWebhook(id, req.user.id);

    this.success(res, result, 'Webhook test completed');
  });

  getWebhookLogs = this.handleAsync(async (req, res) => {
    const { id } = req.params;
    const { page = 1, limit = 50 } = req.query;

    const logs = await this.service.getWebhookLogs(id, req.user.id, {
      page: parseInt(page),
      limit: parseInt(limit)
    });

    this.success(res, logs);
  });

  simulateWebhookEvent = this.handleAsync(async (req, res) => {
    const { event } = req.params;
    const { data } = req.body;

    const result = await this.service.simulateWebhookEvent(event, data);

    this.success(res, result, 'Webhook event simulated successfully');
  });
}

module.exports = new WebhookController();