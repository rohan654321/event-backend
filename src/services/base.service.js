// src/services/base.service.js
const db = require('../config/database');
const redis = require('../config/redis');
const logger = require('../utils/logger');

class BaseService {
  constructor(model) {
    this.model = model;
    this.db = db.client;
  }

  async findById(id, options = {}) {
    try {
      const cacheKey = `${this.model.toLowerCase()}:${id}`;
      
      // Try cache first
      if (options.useCache !== false) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const record = await this.db[this.model].findUnique({
        where: { id },
        include: options.include
      });

      if (record && options.useCache !== false) {
        await redis.set(cacheKey, record, { EX: options.cacheTtl || 300 });
      }

      return record;
    } catch (error) {
      logger.error(`Error finding ${this.model} by id:`, error);
      throw error;
    }
  }

  async findMany(where = {}, options = {}) {
    try {
      const {
        page = 1,
        limit = 20,
        sort = 'createdAt',
        order = 'desc',
        include,
        useCache = false
      } = options;

      const skip = (page - 1) * limit;
      const cacheKey = `${this.model.toLowerCase()}:list:${JSON.stringify({ where, page, limit, sort, order })}`;

      if (useCache) {
        const cached = await redis.get(cacheKey);
        if (cached) {
          return cached;
        }
      }

      const [records, total] = await Promise.all([
        this.db[this.model].findMany({
          where,
          include,
          skip,
          take: limit,
          orderBy: { [sort]: order }
        }),
        this.db[this.model].count({ where })
      ]);

      const result = {
        data: records,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      };

      if (useCache) {
        await redis.set(cacheKey, result, { EX: 60 }); // Short cache for lists
      }

      return result;
    } catch (error) {
      logger.error(`Error finding ${this.model}:`, error);
      throw error;
    }
  }

  async create(data, options = {}) {
    try {
      const record = await this.db[this.model].create({
        data,
        include: options.include
      });

      // Clear relevant caches
      await this.clearCache(record.id);

      return record;
    } catch (error) {
      logger.error(`Error creating ${this.model}:`, error);
      throw error;
    }
  }

  async update(id, data, options = {}) {
    try {
      const record = await this.db[this.model].update({
        where: { id },
        data,
        include: options.include
      });

      await this.clearCache(id);

      return record;
    } catch (error) {
      logger.error(`Error updating ${this.model}:`, error);
      throw error;
    }
  }

  async delete(id, options = {}) {
    try {
      const record = await this.db[this.model].delete({
        where: { id }
      });

      await this.clearCache(id);

      return record;
    } catch (error) {
      logger.error(`Error deleting ${this.model}:`, error);
      throw error;
    }
  }

  async clearCache(id) {
    try {
      const keys = await redis.keys(`${this.model.toLowerCase()}:*`);
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } catch (error) {
      logger.error('Cache clear error:', error);
    }
  }
}

module.exports = BaseService;