// src/routes/event.routes.js
const express = require('express');
const eventController = require('../controllers/event.controller');
const validation = require('../middleware/validation');
const auth = require('../middleware/auth');

const router = express.Router();

// Public routes
router.get('/', eventController.getEvents);
router.get('/featured', eventController.getFeaturedEvents);
router.get('/:id', validation.validateParams(validation.schemas.id), eventController.getEvent);

// Protected routes
router.post(
  '/',
  auth.authenticate,
  auth.authorize(['ORGANIZER', 'ADMIN']),
  validation.validateBody(validation.event.create),
  eventController.createEvent
);

router.put(
  '/:id',
  auth.authenticate,
  validation.validateParams(validation.schemas.id),
  validation.validateBody(validation.event.update),
  eventController.updateEvent
);

router.post(
  '/:id/publish',
  auth.authenticate,
  validation.validateParams(validation.schemas.id),
  eventController.publishEvent
);

router.get(
  '/:id/analytics',
  auth.authenticate,
  validation.validateParams(validation.schemas.id),
  eventController.getEventAnalytics
);

// Event tickets
router.get('/:id/tickets', eventController.getEventTickets);
router.post(
  '/:id/tickets',
  auth.authenticate,
  auth.authorize(['ORGANIZER', 'ADMIN']),
  eventController.createTicket
);

// Event sessions
router.get('/:id/sessions', eventController.getEventSessions);
router.post(
  '/:id/sessions',
  auth.authenticate,
  auth.authorize(['ORGANIZER', 'ADMIN', 'SPEAKER']),
  eventController.createSession
);

module.exports = router;