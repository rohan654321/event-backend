// src/config/kafka.js
const { Kafka, logLevel } = require('kafkajs');
const config = require('./index');
const logger = require('../utils/logger');

class KafkaClient {
  constructor() {
    this.kafka = new Kafka({
      clientId: config.kafka.clientId,
      brokers: config.kafka.brokers,
      logLevel: logLevel.INFO,
      retry: {
        initialRetryTime: 100,
        retries: 8
      }
    });

    this.producer = this.kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000
    });

    this.consumer = this.kafka.consumer({
      groupId: `${config.kafka.clientId}-group`,
      allowAutoTopicCreation: true
    });

    this.admin = this.kafka.admin();
  }

  async connect() {
    try {
      await this.producer.connect();
      await this.consumer.connect();
      await this.admin.connect();
      
      logger.info('Kafka connected successfully');
    } catch (error) {
      logger.error('Kafka connection failed:', error);
      throw error;
    }
  }

  async disconnect() {
    try {
      await this.producer.disconnect();
      await this.consumer.disconnect();
      await this.admin.disconnect();
      
      logger.info('Kafka disconnected successfully');
    } catch (error) {
      logger.error('Kafka disconnection failed:', error);
      throw error;
    }
  }

  async sendMessage(topic, message, key = null) {
    try {
      const messages = [{
        key,
        value: JSON.stringify(message),
        timestamp: Date.now().toString()
      }];

      await this.producer.send({
        topic,
        messages
      });

      logger.debug(`Message sent to topic ${topic}`, { key, messageId: message.id });
    } catch (error) {
      logger.error('Error sending Kafka message:', error);
      throw error;
    }
  }

  async sendMessages(topic, messages) {
    try {
      const kafkaMessages = messages.map(message => ({
        key: message.key || null,
        value: JSON.stringify(message.value),
        timestamp: Date.now().toString()
      }));

      await this.producer.send({
        topic,
        messages: kafkaMessages
      });

      logger.debug(`Batch of ${messages.length} messages sent to topic ${topic}`);
    } catch (error) {
      logger.error('Error sending Kafka messages:', error);
      throw error;
    }
  }

  async subscribe(topic, handler) {
    try {
      await this.consumer.subscribe({ topic, fromBeginning: false });
      
      await this.consumer.run({
        eachMessage: async ({ topic, partition, message }) => {
          try {
            const value = JSON.parse(message.value.toString());
            const key = message.key?.toString();
            
            logger.debug(`Processing message from topic ${topic}`, { key, partition });
            
            await handler(value, { topic, partition, key, offset: message.offset });
          } catch (error) {
            logger.error('Error processing Kafka message:', error);
            // You might want to send to a dead letter queue here
          }
        }
      });

      logger.info(`Subscribed to topic ${topic}`);
    } catch (error) {
      logger.error('Error subscribing to Kafka topic:', error);
      throw error;
    }
  }

  async createTopic(topic, config = {}) {
    try {
      const topicConfig = {
        topic,
        numPartitions: 3,
        replicationFactor: 1,
        ...config
      };

      await this.admin.createTopics({
        topics: [topicConfig]
      });

      logger.info(`Topic ${topic} created successfully`);
    } catch (error) {
      logger.error('Error creating Kafka topic:', error);
      throw error;
    }
  }

  async getTopicMetadata() {
    try {
      return await this.admin.fetchTopicMetadata();
    } catch (error) {
      logger.error('Error fetching topic metadata:', error);
      throw error;
    }
  }
}

module.exports = new KafkaClient();