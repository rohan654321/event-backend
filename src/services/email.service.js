// src/services/email.service.js
const nodemailer = require('nodemailer');
const config = require('../config');
const logger = require('../utils/logger');

class EmailService {
  constructor() {
    this.transporter = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.port,
      secure: config.email.port === 465,
      auth: {
        user: config.email.user,
        pass: config.email.pass
      }
    });
  }

  async sendTemplate(emailData) {
    const { to, subject, template, data } = emailData;

    const html = this.renderTemplate(template, data);

    const mailOptions = {
      from: config.email.from,
      to,
      subject,
      html,
      text: this.htmlToText(html)
    };

    try {
      const result = await this.transporter.sendMail(mailOptions);
      logger.info('Email sent successfully:', { to, subject, messageId: result.messageId });
      return result;
    } catch (error) {
      logger.error('Error sending email:', error);
      throw error;
    }
  }

  renderTemplate(template, data) {
    const templates = {
      welcome: `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #4F46E5; color: white; padding: 20px; text-align: center; }
                .content { padding: 20px; background: #f9f9f9; }
                .footer { padding: 20px; text-align: center; color: #666; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>Welcome to EventHub!</h1>
                </div>
                <div class="content">
                    <h2>Hello ${data.name},</h2>
                    <p>Welcome to EventHub! We're excited to have you on board.</p>
                    <p>Get started by exploring upcoming events or creating your own.</p>
                    <a href="${data.actionUrl}" style="background: #4F46E5; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Get Started</a>
                </div>
                <div class="footer">
                    <p>&copy; 2024 EventHub. All rights reserved.</p>
                </div>
            </div>
        </body>
        </html>
      `,
      booking_confirmation: `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #10B981; color: white; padding: 20px; text-align: center; }
                .content { padding: 20px; background: #f9f9f9; }
                .ticket { background: white; padding: 15px; margin: 10px 0; border-left: 4px solid #10B981; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>Booking Confirmed!</h1>
                </div>
                <div class="content">
                    <h2>Hello ${data.name},</h2>
                    <p>Your booking for <strong>${data.eventTitle}</strong> has been confirmed.</p>
                    
                    <div class="ticket">
                        <h3>Booking Details</h3>
                        <p><strong>Event:</strong> ${data.eventTitle}</p>
                        <p><strong>Date:</strong> ${data.eventDate}</p>
                        <p><strong>Venue:</strong> ${data.eventVenue}</p>
                        <p><strong>Tickets:</strong> ${data.quantity}</p>
                        <p><strong>Total:</strong> $${data.amount}</p>
                    </div>
                    
                    <p>Your QR code is attached to this email. Present it at the event entrance.</p>
                    <a href="${data.actionUrl}" style="background: #10B981; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Booking</a>
                </div>
            </div>
        </body>
        </html>
      `,
      notification: `
        <!DOCTYPE html>
        <html>
        <head>
            <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: #6366F1; color: white; padding: 20px; text-align: center; }
                .content { padding: 20px; background: #f9f9f9; }
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>${data.title}</h1>
                </div>
                <div class="content">
                    <p>Hello ${data.name},</p>
                    <p>${data.message}</p>
                    ${data.actionUrl ? `<a href="${data.actionUrl}" style="background: #6366F1; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">${data.actionLabel || 'View Details'}</a>` : ''}
                </div>
            </div>
        </body>
        </html>
      `
    };

    return templates[template] || templates.notification;
  }

  htmlToText(html) {
    return html
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async sendBulkEmails(emails) {
    const results = [];
    
    for (const email of emails) {
      try {
        const result = await this.sendTemplate(email);
        results.push({ success: true, email: email.to, result });
      } catch (error) {
        results.push({ success: false, email: email.to, error: error.message });
      }
    }

    return results;
  }

  async verifyConnection() {
    try {
      await this.transporter.verify();
      logger.info('Email service connected successfully');
      return true;
    } catch (error) {
      logger.error('Email service connection failed:', error);
      return false;
    }
  }
}

module.exports = new EmailService();