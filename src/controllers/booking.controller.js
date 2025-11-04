// src/controllers/booking.controller.js
const BaseController = require('./base.controller');
const bookingService = require('../services/booking.service');
const validation = require('../middleware/validation');
const auth = require('../middleware/auth');
const cache = require('../middleware/cache');
const logger = require('../utils/logger');

class BookingController extends BaseController {
  constructor() {
    super(bookingService);
  }

  createBooking = [
    auth.authenticate,
    auth.authorize(['ATTENDEE']),
    validation.validateBody(validation.booking.create),
    this.handleAsync(async (req, res) => {
      const booking = await this.service.createBooking(req.body, req.user.id);
      
      this.created(res, booking, 'Booking created successfully');
    })
  ];

  confirmBooking = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      const { paymentMethod, paymentData } = req.body;

      const booking = await this.service.findById(id);
      if (!booking) {
        return this.notFound(res, 'Booking not found');
      }

      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to confirm this booking');
      }

      const confirmedBooking = await this.service.confirmBooking(id, {
        method: paymentMethod,
        ...paymentData
      });

      this.success(res, confirmedBooking, 'Booking confirmed successfully');
    })
  ];

  getBooking = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;

      const booking = await this.service.findById(id, {
        include: {
          ticket: {
            include: {
              event: true
            }
          },
          attendees: true,
          payments: true
        }
      });

      if (!booking) {
        return this.notFound(res, 'Booking not found');
      }

      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view this booking');
      }

      this.success(res, booking);
    })
  ];

getUserBookings = [
  auth.authenticate,
  (req, res, next) => cache.cacheWithTags(300, [`user:bookings:${req.user.id}`])(req, res, next),
  this.handleAsync(async (req, res) => {
    const { page = 1, limit = 20, status } = req.query;

    const result = await this.service.getUserBookings(req.user.id, {
      page: parseInt(page),
      limit: parseInt(limit),
      status,
    });

    this.success(res, result);
  }),
];


  getEventBookings = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN']),
    this.handleAsync(async (req, res) => {
      const { eventId } = req.params;
      const { page = 1, limit = 50, status } = req.query;

      // Verify event ownership
      const event = await db.client.event.findUnique({
        where: { id: eventId }
      });

      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view bookings for this event');
      }

      const result = await this.service.getEventBookings(eventId, {
        page: parseInt(page),
        limit: parseInt(limit),
        status
      });

      this.success(res, result);
    })
  ];

  cancelBooking = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      const { reason } = req.body;

      const booking = await this.service.findById(id);
      if (!booking) {
        return this.notFound(res, 'Booking not found');
      }

      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to cancel this booking');
      }

      const cancelledBooking = await this.service.cancelBooking(id, reason);
      this.success(res, cancelledBooking, 'Booking cancelled successfully');
    })
  ];

  checkInBooking = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN', 'VOLUNTEER']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      const { attendeeEmail } = req.body;

      const booking = await this.service.findById(id);
      if (!booking) {
        return this.notFound(res, 'Booking not found');
      }

      // Verify event access
      const event = await db.client.event.findUnique({
        where: { id: booking.ticket.eventId }
      });

      if (!event) {
        return this.notFound(res, 'Event not found');
      }

      if (event.organizerId !== req.user.id && req.user.role !== 'ADMIN' && req.user.role !== 'VOLUNTEER') {
        return this.forbidden(res, 'Not authorized to check in for this event');
      }

      const checkedInBooking = await this.service.checkInBooking(id, attendeeEmail);
      this.success(res, checkedInBooking, 'Check-in successful');
    })
  ];

  downloadTickets = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;

      const booking = await this.service.findById(id, {
        include: {
          ticket: {
            include: {
              event: true
            }
          },
          attendees: true
        }
      });

      if (!booking) {
        return this.notFound(res, 'Booking not found');
      }

      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to download these tickets');
      }

      if (booking.status !== 'CONFIRMED') {
        return this.badRequest(res, 'Cannot download tickets for unconfirmed booking');
      }

      // Generate PDF tickets
      const ticketsPdf = await this.service.generateTicketsPdf(booking);
      
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=tickets-${booking.id}.pdf`);
      res.send(ticketsPdf);
    })
  ];
}

module.exports = new BookingController();