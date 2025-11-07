const { PrismaClient } = require('@prisma/client');
const config = require('./index');
const logger = require('../utils/logger');

class Database {
  constructor() {
    this.client = new PrismaClient({
      log: [
        { level: 'warn', emit: 'event' },
        { level: 'error', emit: 'event' },
        { level: 'info', emit: 'event' },
        { level: 'query', emit: 'event' }
      ],
      errorFormat: 'pretty'
    });

    this.setupEventListeners();
  }

  setupEventListeners() {
    this.client.$on('warn', (e) => {
      logger.warn('Prisma Warning:', e);
    });

    this.client.$on('error', (e) => {
      logger.error('Prisma Error:', e);
    });

    this.client.$on('info', (e) => {
      logger.info('Prisma Info:', e);
    });

    this.client.$on('query', (e) => {
      logger.debug('Prisma Query:', {
        query: e.query,
        duration: e.duration,
        timestamp: e.timestamp
      });
    });
  }

  async connect() {
    try {
      await this.client.$connect();
      logger.info('Database connected successfully');
      return true;
    } catch (error) {
      logger.error('Database connection failed:', error);
      throw error;
    }
  }

  async disconnect() {
    try {
      await this.client.$disconnect();
      logger.info('Database disconnected successfully');
      return true;
    } catch (error) {
      logger.error('Database disconnection failed:', error);
      throw error;
    }
  }

  async healthCheck() {
    try {
      // Add timeout to prevent hanging
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Database health check timeout')), 5000);
      });
      
      await Promise.race([
        this.client.$queryRaw`SELECT 1`,
        timeoutPromise
      ]);
      return true;
    } catch (error) {
      logger.error('Database health check failed:', error);
      return false;
    }
  }
}

module.exports = new Database();