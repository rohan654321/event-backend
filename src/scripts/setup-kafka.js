// src/scripts/setup-kafka.js
const kafka = require('../config/kafka');
const logger = require('../utils/logger');

async function setupKafka() {
  try {
    await kafka.connect();
    
    // Create necessary topics
    const topics = [
      'user.registered',
      'user.updated',
      'user.deactivated',
      'event.created',
      'event.published',
      'event.updated',
      'booking.created',
      'booking.confirmed',
      'booking.cancelled',
      'booking.checked_in',
      'session.created',
      'session.live.started',
      'session.live.ended',
      'notification.process',
      'notification.scheduled',
      'analytics.track'
    ];

    for (const topic of topics) {
      try {
        await kafka.createTopic(topic, {
          numPartitions: 3,
          replicationFactor: 1
        });
        logger.info(`Created topic: ${topic}`);
      } catch (error) {
        if (error.message.includes('Topic already exists')) {
          logger.info(`Topic already exists: ${topic}`);
        } else {
          throw error;
        }
      }
    }

    logger.info('Kafka setup completed successfully');
    await kafka.disconnect();
  } catch (error) {
    logger.error('Kafka setup failed:', error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  setupKafka();
}

module.exports = setupKafka;