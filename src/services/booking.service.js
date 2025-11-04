// src/services/booking.service.js
const BaseService = require('./base.service');
const db = require('../config/database');
const redis = require('../config/redis');
const kafka = require('../config/kafka');
const logger = require('../utils/logger');

class BookingService extends BaseService {
  constructor() {
    super('Booking');
  }

  async createBooking(bookingData, userId) {
    const { ticketId, quantity, attendees } = bookingData;

    return await db.client.$transaction(async (tx) => {
      // Check ticket availability
      const ticket = await tx.ticket.findUnique({
        where: { id: ticketId },
        include: { event: true }
      });

      if (!ticket || ticket.status !== 'AVAILABLE') {
        throw new Error('Ticket not available');
      }

      if (ticket.quantity - ticket.sold < quantity) {
        throw new Error('Not enough tickets available');
      }

      // Calculate total amount
      const totalAmount = ticket.price * quantity;

      // Create booking
      const booking = await tx.booking.create({
        data: {
          ticketId,
          attendeeId: userId,
          quantity,
          totalAmount,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 minutes
          attendees: {
            create: attendees.map(attendee => ({
              firstName: attendee.firstName,
              lastName: attendee.lastName,
              email: attendee.email,
              company: attendee.company,
              jobTitle: attendee.jobTitle
            }))
          }
        },
        include: {
          ticket: {
            include: {
              event: true
            }
          },
          attendees: true
        }
      });

      // Update ticket sold count
      await tx.ticket.update({
        where: { id: ticketId },
        data: {
          sold: { increment: quantity },
          ...(ticket.quantity - (ticket.sold + quantity) <= 0 && {
            status: 'SOLD_OUT'
          })
        }
      });

      // Send booking confirmation event
      await kafka.sendMessage('booking.created', {
        bookingId: booking.id,
        userId,
        eventId: ticket.event.id,
        amount: totalAmount,
        quantity
      });

      return booking;
    });
  }

  async confirmBooking(bookingId, paymentData) {
    return await db.client.$transaction(async (tx) => {
      const booking = await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: 'CONFIRMED',
          expiresAt: null
        },
        include: {
          ticket: {
            include: {
              event: true
            }
          },
          attendees: true
        }
      });

      // Create payment record
      await tx.payment.create({
        data: {
          bookingId,
          amount: booking.totalAmount,
          ...paymentData
        }
      });

      // Generate QR codes for attendees
      const qrCode = await this.generateQRCode(bookingId);
      await tx.booking.update({
        where: { id: bookingId },
        data: { qrCode }
      });

      // Send confirmation notifications
      await kafka.sendMessage('booking.confirmed', {
        bookingId,
        userId: booking.attendeeId,
        eventId: booking.ticket.event.id
      });

      return booking;
    });
  }

  async generateQRCode(bookingId) {
    // Implement QR code generation logic
    return `qr-${bookingId}-${Date.now()}`;
  }

  async checkInBooking(bookingId, attendeeEmail = null) {
    const booking = await db.client.booking.findUnique({
      where: { id: bookingId },
      include: {
        attendees: true,
        ticket: {
          include: {
            event: true
          }
        }
      }
    });

    if (!booking) {
      throw new Error('Booking not found');
    }

    if (booking.status !== 'CONFIRMED') {
      throw new Error('Booking is not confirmed');
    }

    let updateData = {};
    
    if (attendeeEmail) {
      // Check in specific attendee
      const attendee = booking.attendees.find(a => a.email === attendeeEmail);
      if (!attendee) {
        throw new Error('Attendee not found in this booking');
      }

      if (attendee.checkedIn) {
        throw new Error('Attendee already checked in');
      }

      await db.client.bookingAttendee.update({
        where: { id: attendee.id },
        data: {
          checkedIn: true,
          checkedInAt: new Date()
        }
      });

      // If all attendees checked in, mark booking as checked in
      const allCheckedIn = booking.attendees.every(a => 
        a.email === attendeeEmail ? true : a.checkedIn
      );

      if (allCheckedIn) {
        updateData.checkedInAt = new Date();
        updateData.status = 'CHECKED_IN';
      }
    } else {
      // Check in entire booking
      if (booking.checkedInAt) {
        throw new Error('Booking already checked in');
      }

      updateData = {
        checkedInAt: new Date(),
        status: 'CHECKED_IN'
      };

      // Mark all attendees as checked in
      await db.client.bookingAttendee.updateMany({
        where: { bookingId },
        data: {
          checkedIn: true,
          checkedInAt: new Date()
        }
      });
    }

    const updatedBooking = await db.client.booking.update({
      where: { id: bookingId },
      data: updateData,
      include: {
        attendees: true,
        ticket: {
          include: {
            event: true
          }
        }
      }
    });

    await kafka.sendMessage('booking.checked_in', {
      bookingId,
      eventId: booking.ticket.event.id,
      attendeeEmail
    });

    return updatedBooking;
  }

  async getUserBookings(userId, options = {}) {
    const { page = 1, limit = 20, status } = options;
    
    const where = { attendeeId: userId };
    if (status) where.status = status;

    return await this.findMany(where, {
      page,
      limit,
      include: {
        ticket: {
          include: {
            event: {
              select: {
                id: true,
                title: true,
                startDate: true,
                venue: true,
                city: true,
                country: true
              }
            }
          }
        },
        attendees: true,
        payments: {
          where: { status: 'COMPLETED' }
        }
      },
      sort: 'bookedAt',
      order: 'desc'
    });
  }

  async getEventBookings(eventId, options = {}) {
    const { page = 1, limit = 50, status } = options;
    
    const where = {
      ticket: { eventId }
    };
    if (status) where.status = status;

    const bookings = await db.client.booking.findMany({
      where,
      include: {
        attendee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true
          }
        },
        ticket: true,
        attendees: true
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { bookedAt: 'desc' }
    });

    const total = await db.client.booking.count({ where });

    return {
      data: bookings,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  async cancelBooking(bookingId, reason) {
    return await db.client.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          ticket: true,
          payments: true
        }
      });

      if (!booking) {
        throw new Error('Booking not found');
      }

      if (['CANCELLED', 'CHECKED_IN'].includes(booking.status)) {
        throw new Error(`Cannot cancel booking with status: ${booking.status}`);
      }

      // Update booking status
      const updatedBooking = await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: 'CANCELLED',
          notes: reason
        },
        include: {
          ticket: {
            include: {
              event: true
            }
          }
        }
      });

      // Restore ticket availability
      await tx.ticket.update({
        where: { id: booking.ticketId },
        data: {
          sold: { decrement: booking.quantity },
          status: 'AVAILABLE'
        }
      });

      // Refund payment if exists
      const completedPayment = booking.payments.find(p => p.status === 'COMPLETED');
      if (completedPayment) {
        await tx.payment.update({
          where: { id: completedPayment.id },
          data: {
            status: 'REFUNDED',
            refundedAt: new Date(),
            refundReason: reason
          }
        });
      }

      await kafka.sendMessage('booking.cancelled', {
        bookingId,
        userId: booking.attendeeId,
        eventId: booking.ticket.event.id,
        reason
      });

      return updatedBooking;
    });
  }
}

module.exports = new BookingService();