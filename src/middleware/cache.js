// src/middleware/cache.js
const redis = require('../config/redis');
const logger = require('../utils/logger');

class CacheMiddleware {
  // Cache response for GET requests
  cache = (duration = 300) => {
    return async (req, res, next) => {
      if (req.method !== 'GET') {
        return next();
      }

      const key = `cache:${req.originalUrl}`;

      try {
        const cached = await redis.get(key);
        
        if (cached) {
          logger.debug(`Cache hit for ${key}`);
          return res.json(JSON.parse(cached));
        }

        // Override res.json to cache the response
        const originalJson = res.json;
        res.json = function(data) {
          redis.set(key, JSON.stringify(data), { EX: duration })
            .catch(err => logger.error('Cache set error:', err));
          
          originalJson.call(this, data);
        };

        next();
      } catch (error) {
        logger.error('Cache middleware error:', error);
        next();
      }
    };
  };

  // Clear cache for specific patterns
  clearCache = (patterns = []) => {
    return async (req, res, next) => {
      // Store original send function
      const originalSend = res.send;

      res.send = async function(data) {
        try {
          // Clear cache patterns after successful response
          if (res.statusCode < 400) {
            for (const pattern of patterns) {
              const keys = await redis.keys(`cache:${pattern}`);
              if (keys.length > 0) {
                await redis.del(...keys);
                logger.debug(`Cleared cache for pattern: ${pattern}`);
              }
            }
          }
        } catch (error) {
          logger.error('Cache clear error:', error);
        }

        originalSend.call(this, data);
      };

      next();
    };
  };

  // Cache with tags for more granular control
  cacheWithTags = (duration = 300, tags = []) => {
    return async (req, res, next) => {
      if (req.method !== 'GET') {
        return next();
      }

      const key = `cache:${req.originalUrl}`;
      const tagKeys = tags.map(tag => `tag:${tag}`);

      try {
        const cached = await redis.get(key);
        
        if (cached) {
          logger.debug(`Cache hit for ${key}`);
          return res.json(JSON.parse(cached));
        }

        const originalJson = res.json;
        res.json = async function(data) {
          // Store the main cache
          await redis.set(key, JSON.stringify(data), { EX: duration });
          
          // Store tag associations
          for (const tagKey of tagKeys) {
            await redis.sAdd(tagKey, key);
            await redis.expire(tagKey, duration);
          }

          originalJson.call(this, data);
        };

        next();
      } catch (error) {
        logger.error('Cache with tags error:', error);
        next();
      }
    };
  };

  // Clear cache by tags
  clearCacheByTags = (tags = []) => {
    return async (req, res, next) => {
      const originalSend = res.send;

      res.send = async function(data) {
        if (res.statusCode < 400) {
          try {
            for (const tag of tags) {
              const tagKey = `tag:${tag}`;
              const keys = await redis.sMembers(tagKey);
              
              if (keys.length > 0) {
                await redis.del(...keys);
                await redis.del(tagKey);
                logger.debug(`Cleared cache for tag: ${tag}`);
              }
            }
          } catch (error) {
            logger.error('Clear cache by tags error:', error);
          }
        }

        originalSend.call(this, data);
      };

      next();
    };
  };
}

module.exports = new CacheMiddleware();