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

      // 👇 Prevent crash if Redis fails
      logger.warn(
        `⚠️ Redis connection failed: ${error.message}. Continuing without Redis.`
      );

      // Don't throw — just continue
      return null;
    }
  }

  async disconnect() {
    try {
      if (this.client) {
        await this.client.quit();
        this.isConnected = false;
        logger.info('Redis client disconnected');
      }
    } catch (error) {
      logger.error('Redis disconnect error:', error.message);
    }
  }


  async set(key, value, options = {}) {
    try {
      const serializedValue = typeof value === 'object' ? JSON.stringify(value) : value;
      return await this.client.set(key, serializedValue, options);
    } catch (error) {
      logger.error('Redis set error:', error);
      throw error;
    }
  }

  async get(key) {
    try {
      const value = await this.client.get(key);
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error('Redis get error:', error);
      throw error;
    }
  }

  async del(key) {
    try {
      return await this.client.del(key);
    } catch (error) {
      logger.error('Redis delete error:', error);
      throw error;
    }
  }

  async exists(key) {
    try {
      return await this.client.exists(key);
    } catch (error) {
      logger.error('Redis exists error:', error);
      throw error;
    }
  }

  async expire(key, seconds) {
    try {
      return await this.client.expire(key, seconds);
    } catch (error) {
      logger.error('Redis expire error:', error);
      throw error;
    }
  }

  async hSet(key, field, value) {
    try {
      const serializedValue = typeof value === 'object' ? JSON.stringify(value) : value;
      return await this.client.hSet(key, field, serializedValue);
    } catch (error) {
      logger.error('Redis hSet error:', error);
      throw error;
    }
  }

  async hGet(key, field) {
    try {
      const value = await this.client.hGet(key, field);
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      logger.error('Redis hGet error:', error);
      throw error;
    }
  }

  async hGetAll(key) {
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
      throw error;
    }
  }

  async publish(channel, message) {
    try {
      const serializedMessage = typeof message === 'object' ? JSON.stringify(message) : message;
      return await this.client.publish(channel, serializedMessage);
    } catch (error) {
      logger.error('Redis publish error:', error);
      throw error;
    }
  }

  async subscribe(channel, callback) {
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
      throw error;
    }
  }

  // Rate limiting
  async rateLimit(key, windowMs, maxRequests) {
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
      throw error;
    }
  }
}

module.exports = new RedisClient();