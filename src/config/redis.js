const Redis = require('redis');
const config = require('./index');
const logger = require('../utils/logger');

class RedisClient {
  constructor() {
    this.client = null;
    this.isConnected = false;
  }

  async connect() {
    try {
      this.client = Redis.createClient({
        url: config.redis.url,
        ...(config.redis.password && { password: config.redis.password })
      });

      this.client.on('error', (err) => {
        logger.error('Redis Client Error:', err.message);
        this.isConnected = false;
      });

      this.client.on('connect', () => {
        logger.info('Redis Client Connected');
        this.isConnected = true;
      });

      this.client.on('end', () => {
        logger.warn('Redis Client Disconnected');
        this.isConnected = false;
      });

      await this.client.connect();
      logger.info('Redis connection established successfully');
    } catch (error) {
      this.isConnected = false;
      logger.warn(`⚠️ Redis connection failed: ${error.message}. Continuing without Redis.`);
      return null;
    }
  }

  async disconnect() {
    try {
      if (this.client && this.isConnected) {
        await this.client.quit();
        this.isConnected = false;
        logger.info('Redis client disconnected');
      }
    } catch (error) {
      logger.error('Redis disconnect error:', error.message);
    }
  }

  // All methods now check connection first and return safe defaults
  async set(key, value, options = {}) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, skip set');
      return null;
    }
    try {
      const serializedValue = typeof value === 'object' ? JSON.stringify(value) : value;
      return await this.client.set(key, serializedValue, options);
    } catch (error) {
      logger.error('Redis set error:', error);
      return null;
    }
  }

  async get(key) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, returning null');
      return null;
    }
    try {
      const value = await this.client.get(key);
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error('Redis get error:', error);
      return null;
    }
  }

  async del(key) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, skip delete');
      return 0;
    }
    try {
      return await this.client.del(key);
    } catch (error) {
      logger.error('Redis delete error:', error);
      return 0;
    }
  }

  async exists(key) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, returning false');
      return 0;
    }
    try {
      return await this.client.exists(key);
    } catch (error) {
      logger.error('Redis exists error:', error);
      return 0;
    }
  }

  async expire(key, seconds) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, skip expire');
      return 0;
    }
    try {
      return await this.client.expire(key, seconds);
    } catch (error) {
      logger.error('Redis expire error:', error);
      return 0;
    }
  }

  async hSet(key, field, value) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, skip hSet');
      return 0;
    }
    try {
      const serializedValue = typeof value === 'object' ? JSON.stringify(value) : value;
      return await this.client.hSet(key, field, serializedValue);
    } catch (error) {
      logger.error('Redis hSet error:', error);
      return 0;
    }
  }

  async hGet(key, field) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, returning null');
      return null;
    }
    try {
      const value = await this.client.hGet(key, field);
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error('Redis hGet error:', error);
      return null;
    }
  }

  async hGetAll(key) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, returning empty object');
      return {};
    }
    try {
      const result = await this.client.hGetAll(key);
      const parsedResult = {};
      
      for (const [field, value] of Object.entries(result)) {
        try {
          parsedResult[field] = JSON.parse(value);
        } catch {
          parsedResult[field] = value;
        }
      }
      
      return parsedResult;
    } catch (error) {
      logger.error('Redis hGetAll error:', error);
      return {};
    }
  }

  async publish(channel, message) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, skip publish');
      return 0;
    }
    try {
      const serializedMessage = typeof message === 'object' ? JSON.stringify(message) : message;
      return await this.client.publish(channel, serializedMessage);
    } catch (error) {
      logger.error('Redis publish error:', error);
      return 0;
    }
  }

  async subscribe(channel, callback) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, skip subscribe');
      return null;
    }
    try {
      const subscriber = this.client.duplicate();
      await subscriber.connect();
      
      await subscriber.subscribe(channel, (message) => {
        try {
          const parsedMessage = JSON.parse(message);
          callback(parsedMessage);
        } catch {
          callback(message);
        }
      });

      return subscriber;
    } catch (error) {
      logger.error('Redis subscribe error:', error);
      return null;
    }
  }

  async rateLimit(key, windowMs, maxRequests) {
    if (!this.isConnected) {
      logger.warn('Redis not connected, allowing request');
      return false;
    }
    try {
      const now = Date.now();
      const windowStart = now - windowMs;
      
      const multi = this.client.multi();
      multi.zRemRangeByScore(key, 0, windowStart);
      multi.zRange(key, 0, -1);
      multi.zAdd(key, { score: now, value: now.toString() });
      multi.expire(key, Math.ceil(windowMs / 1000));
      
      const results = await multi.exec();
      const requests = results[1];
      
      return requests.length >= maxRequests;
    } catch (error) {
      logger.error('Redis rate limit error:', error);
      return false; // Allow request if Redis fails
    }
  }
}

module.exports = new RedisClient();