// src/controllers/booking.controller.js
const QRCode = require("qrcode");
const BookingService = require("../services/booking.service");
const logger = require("../utils/logger");

class BookingController {
  // 🧩 Helper to wrap async methods safely
  handleAsync(fn) {
    return (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    };
  }

  // 🎟 Create new booking
  createBooking = this.handleAsync(async (req, res) => {
    const booking = await BookingService.createBooking(req.user.id, req.body);
    res.status(201).json({ success: true, data: booking });
  });

  // 🧾 Get bookings for logged-in user
  getUserBookings = this.handleAsync(async (req, res) => {
    const bookings = await BookingService.getUserBookings(req.user.id);
    res.json({ success: true, data: bookings });
  });

  // 🔍 Get booking details by ID
  getBooking = this.handleAsync(async (req, res) => {
    const booking = await BookingService.getBookingById(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, error: "Booking not found" });
    }
    res.json({ success: true, data: booking });
  });

  // ✅ Confirm booking
  confirmBooking = this.handleAsync(async (req, res) => {
    const booking = await BookingService.confirmBooking(req.params.id, req.body);
    res.json({ success: true, data: booking });
  });

  // ❌ Cancel booking
  cancelBooking = this.handleAsync(async (req, res) => {
    const result = await BookingService.cancelBooking(req.params.id, req.user.id);
    res.json({ success: true, message: "Booking cancelled successfully", data: result });
  });

  // 🧾 Check-in booking (for organizers/admins)
  checkInBooking = this.handleAsync(async (req, res) => {
    const booking = await BookingService.checkIn(req.params.id, req.user.id);
    res.json({ success: true, data: booking });
  });

  // 🧩 Get QR code for a booking
  getQRCode = this.handleAsync(async (req, res) => {
    const { id } = req.params;
    const booking = await BookingService.getBookingById(id);

    if (!booking) {
      return res.status(404).json({ success: false, error: "Booking not found" });
    }

    const qrData = JSON.stringify({
      bookingId: booking.id,
      eventId: booking.eventId,
      userId: booking.userId,
      checkInStatus: booking.status,
    });

    const qrCode = await QRCode.toDataURL(qrData);

    res.json({
      success: true,
      data: { qrCode, bookingId: booking.id },
    });
  });

  // 📩 Resend confirmation email
  resendConfirmation = this.handleAsync(async (req, res) => {
    await BookingService.resendConfirmation(req.params.id);
    res.json({ success: true, message: "Confirmation email resent" });
  });

  // 🎫 Download tickets
  downloadTickets = this.handleAsync(async (req, res) => {
    const fileBuffer = await BookingService.generateTickets(req.params.id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="tickets-${req.params.id}.pdf"`);
    res.send(fileBuffer);
  });

  // 📊 Get all bookings (admin)
  getAllBookings = this.handleAsync(async (req, res) => {
    const bookings = await BookingService.getAllBookings();
    res.json({ success: true, data: bookings });
  });

  // 📈 Event bookings (organizer/admin)
  getEventBookings = this.handleAsync(async (req, res) => {
    const eventId = req.params.eventId;
    const bookings = await BookingService.getEventBookings(eventId);
    res.json({ success: true, data: bookings });
  });

  // 📊 Analytics for event bookings
  getEventBookingAnalytics = this.handleAsync(async (req, res) => {
    const analytics = await BookingService.getEventBookingAnalytics(req.params.eventId);
    res.json({ success: true, data: analytics });
  });

  // 📤 Export event bookings (CSV or Excel)
  exportEventBookings = this.handleAsync(async (req, res) => {
    const fileBuffer = await BookingService.exportEventBookings(req.params.eventId);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="bookings-${req.params.eventId}.csv"`);
    res.send(fileBuffer);
  });

  // 🛠 Admin update booking
  adminUpdateBooking = this.handleAsync(async (req, res) => {
    const booking = await BookingService.adminUpdateBooking(req.params.id, req.body);
    res.json({ success: true, data: booking });
  });

  // 🗑 Admin delete booking
  adminDeleteBooking = this.handleAsync(async (req, res) => {
    await BookingService.adminDeleteBooking(req.params.id);
    res.json({ success: true, message: "Booking deleted successfully" });
  });

  // 🧾 Process refund
  processRefund = this.handleAsync(async (req, res) => {
    const result = await BookingService.processRefund(req.params.id, req.body);
    res.json({ success: true, data: result });
  });

  // 💳 Refund status
  getRefundStatus = this.handleAsync(async (req, res) => {
    const status = await BookingService.getRefundStatus(req.params.id);
    res.json({ success: true, data: status });
  });

  // 🕒 Waitlist management
  addToWaitlist = this.handleAsync(async (req, res) => {
    const result = await BookingService.addToWaitlist(req.user.id, req.params.eventId);
    res.json({ success: true, data: result });
  });

  removeFromWaitlist = this.handleAsync(async (req, res) => {
    await BookingService.removeFromWaitlist(req.user.id, req.params.eventId);
    res.json({ success: true, message: "Removed from waitlist" });
  });

  getWaitlist = this.handleAsync(async (req, res) => {
    const waitlist = await BookingService.getWaitlist(req.params.eventId);
    res.json({ success: true, data: waitlist });
  });
}

module.exports = new BookingController();
