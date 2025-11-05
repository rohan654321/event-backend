const express = require('express');
const bookingController = require('../controllers/booking.controller');

const router = express.Router();

// Public or authenticated routes depending on your middleware

// Create booking
router.post('/', bookingController.createBooking);

// Confirm booking
router.post('/:id/confirm', bookingController.confirmBooking);

// Cancel booking
router.patch('/:id/cancel', bookingController.cancelBooking);

// Get a single booking
router.get('/:id', bookingController.getBooking);

// Get logged-in user's bookings
router.get('/user/me', bookingController.getUserBookings);

// Check-in booking
router.post('/:id/checkin', bookingController.checkInBooking);

// Download tickets
router.get('/:id/tickets', bookingController.downloadTickets);

// QR Code
router.get('/:id/qrcode', bookingController.getQRCode);

// Admin / Organizer
router.get('/event/:eventId', bookingController.getEventBookings);
router.get('/event/:eventId/analytics', bookingController.getEventBookingAnalytics);
router.get('/event/:eventId/export', bookingController.exportEventBookings);
router.put('/:id/admin', bookingController.adminUpdateBooking);
router.delete('/:id/admin', bookingController.adminDeleteBooking);

// Refunds
router.post('/:id/refund', bookingController.processRefund);
router.get('/:id/refund/status', bookingController.getRefundStatus);

// Waitlist
router.post('/event/:eventId/waitlist', bookingController.addToWaitlist);
router.delete('/event/:eventId/waitlist', bookingController.removeFromWaitlist);
router.get('/event/:eventId/waitlist', bookingController.getWaitlist);

module.exports = router;
