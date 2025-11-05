// src/controllers/booking.controller.js
const BaseController = require('./base.controller');
const bookingService = require('../services/booking.service');
const validation = require('../middleware/validation');
const auth = require('../middleware/auth');
const cache = require('../middleware/cache');
const logger = require('../utils/logger');
const QRCode = require("qrcode");

class BookingController extends BaseController {
  constructor() {
    super(bookingService);
  }

  /**
   * ✅ Create Booking
   */
  createBooking = [
    auth.authenticate,
    auth.authorize(['ATTENDEE']),
    validation.validateBody(validation.booking?.create),
    this.handleAsync(async (req, res) => {
      const booking = await this.service.createBooking(req.body, req.user.id);
      this.created(res, booking, 'Booking created successfully');
    })
  ];

  /**
   * ✅ Confirm Booking
   */
  confirmBooking = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      const { paymentMethod, paymentData } = req.body;

      const booking = await this.service.findById(id);
      if (!booking) return this.notFound(res, 'Booking not found');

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

  /**
   * ✅ Get Single Booking
   */
  getBooking = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const booking = await this.service.findById(req.params.id, {
        include: {
          ticket: { include: { event: true } },
          attendees: true,
          payments: true
        }
      });

      if (!booking) return this.notFound(res, 'Booking not found');

      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to view this booking');
      }

      this.success(res, booking);
    })
  ];

  /**
   * ✅ Get User Bookings
   */
  getUserBookings = [
    auth.authenticate,
    (req, res, next) => cache.cacheWithTags(300, [`user:bookings:${req.user.id}`])(req, res, next),
    this.handleAsync(async (req, res) => {
      const { page = 1, limit = 20, status } = req.query;

      const result = await this.service.getUserBookings(req.user.id, {
        page: parseInt(page),
        limit: parseInt(limit),
        status
      });

      this.success(res, result);
    })
  ];

  /**
   * ✅ Get Event Bookings (Organizer/Admin)
   */
  getEventBookings = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN']),
    this.handleAsync(async (req, res) => {
      const { eventId } = req.params;
      const { page = 1, limit = 50, status } = req.query;

      const result = await this.service.getEventBookings(eventId, {
        page: parseInt(page),
        limit: parseInt(limit),
        status
      });

      this.success(res, result);
    })
  ];

  /**
   * ✅ Cancel Booking
   */
  cancelBooking = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const booking = await this.service.findById(req.params.id);
      if (!booking) return this.notFound(res, 'Booking not found');

      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN') {
        return this.forbidden(res, 'Not authorized to cancel this booking');
      }

      const cancelledBooking = await this.service.cancelBooking(req.params.id, req.body.reason);
      this.success(res, cancelledBooking, 'Booking cancelled successfully');
    })
  ];

  /**
   * ✅ Check-in
   */
  checkInBooking = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN', 'VOLUNTEER']),
    this.handleAsync(async (req, res) => {
      const { id } = req.params;
      const { attendeeEmail } = req.body;

      const checkedInBooking = await this.service.checkInBooking(id, attendeeEmail);
      this.success(res, checkedInBooking, 'Check-in successful');
    })
  ];

  /**
   * ✅ Download Tickets (PDF)
   */
  downloadTickets = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const booking = await this.service.findById(req.params.id, {
        include: {
          ticket: { include: { event: true } },
          attendees: true
        }
      });

      if (!booking) return this.notFound(res, 'Booking not found');
      if (booking.attendeeId !== req.user.id && req.user.role !== 'ADMIN')
        return this.forbidden(res, 'Not authorized');

      if (booking.status !== 'CONFIRMED')
        return this.badRequest(res, 'Cannot download tickets for unconfirmed booking');

      const pdf = await this.service.generateTicketsPdf(booking);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=tickets-${booking.id}.pdf`);
      res.send(pdf);
    })
  ];

  /**
   * ✅ QR Code
   */
  getQRCode = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const booking = await this.service.findById(req.params.id);
      if (!booking) return this.notFound(res, 'Booking not found');

      const qrData = JSON.stringify({
        bookingId: booking.id,
        eventId: booking.ticket?.eventId,
        userId: booking.attendeeId,
        status: booking.status
      });

      const qrCode = await QRCode.toDataURL(qrData);
      this.success(res, { qrCode });
    })
  ];

  /**
   * ✅ Event Analytics
   */
  getEventBookingAnalytics = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN']),
    this.handleAsync(async (req, res) => {
      const data = await this.service.getEventBookingAnalytics(req.params.eventId);
      this.success(res, data);
    })
  ];

  /**
   * ✅ Export Event Bookings (CSV)
   */
  exportEventBookings = [
    auth.authenticate,
    auth.authorize(['ORGANIZER', 'ADMIN']),
    this.handleAsync(async (req, res) => {
      const buffer = await this.service.exportEventBookings(req.params.eventId);

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="bookings-${req.params.eventId}.csv"`);
      res.send(buffer);
    })
  ];

  /**
   * ✅ Admin Update
   */
  adminUpdateBooking = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    this.handleAsync(async (req, res) => {
      const data = await this.service.adminUpdateBooking(req.params.id, req.body);
      this.success(res, data);
    })
  ];

  /**
   * ✅ Admin Delete
   */
  adminDeleteBooking = [
    auth.authenticate,
    auth.authorize(['ADMIN']),
    this.handleAsync(async (req, res) => {
      await this.service.adminDeleteBooking(req.params.id);
      this.success(res, null, 'Booking deleted successfully');
    })
  ];

  /**
   * ✅ Refund Processing
   */
  processRefund = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const data = await this.service.processRefund(req.params.id, req.body);
      this.success(res, data);
    })
  ];

  /**
   * ✅ Refund Status
   */
  getRefundStatus = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const status = await this.service.getRefundStatus(req.params.id);
      this.success(res, status);
    })
  ];

  /**
   * ✅ Waitlist: Add
   */
  addToWaitlist = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const data = await this.service.addToWaitlist(req.user.id, req.params.eventId);
      this.success(res, data);
    })
  ];

  /**
   * ✅ Waitlist: Remove
   */
  removeFromWaitlist = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      await this.service.removeFromWaitlist(req.user.id, req.params.eventId);
      this.success(res, null, 'Removed from waitlist');
    })
  ];

  /**
   * ✅ Waitlist: List
   */
  getWaitlist = [
    auth.authenticate,
    this.handleAsync(async (req, res) => {
      const list = await this.service.getWaitlist(req.params.eventId);
      this.success(res, list);
    })
  ];
}

module.exports = new BookingController();
