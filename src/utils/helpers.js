// src/utils/helpers.js
const moment = require('moment-timezone');
const logger = require('./logger');

class Helpers {
  // Format date for display
  static formatDate(date, format = 'YYYY-MM-DD HH:mm:ss', timezone = 'UTC') {
    return moment(date).tz(timezone).format(format);
  }

  // Calculate time difference
  static timeDifference(fromDate, toDate = new Date(), unit = 'minutes') {
    return moment(toDate).diff(moment(fromDate), unit);
  }

  // Generate slug from title
  static generateSlug(title) {
    return title
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  // Truncate text
  static truncateText(text, length = 100) {
    if (text.length <= length) return text;
    return text.substring(0, length).trim() + '...';
  }

  // Format currency
  static formatCurrency(amount, currency = 'USD', locale = 'en-US') {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currency
    }).format(amount);
  }

  // Generate random color
  static generateColor() {
    return '#' + Math.floor(Math.random()*16777215).toString(16);
  }

  // Deep clone object
  static deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  // Check if object is empty
  static isEmpty(obj) {
    return Object.keys(obj).length === 0;
  }

  // Get pagination info
  static getPagination(page = 1, limit = 20, total) {
    const pages = Math.ceil(total / limit);
    const hasNext = page < pages;
    const hasPrev = page > 1;

    return {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      pages,
      hasNext,
      hasPrev
    };
  }

  // Generate order by object for Prisma
  static getOrderBy(sort = 'createdAt', order = 'desc') {
    return { [sort]: order };
  }

  // Validate and parse JSON
  static safeJsonParse(str, defaultValue = {}) {
    try {
      return JSON.parse(str);
    } catch (error) {
      logger.warn('Failed to parse JSON:', error.message);
      return defaultValue;
    }
  }

  // Group array by key
  static groupBy(array, key) {
    return array.reduce((groups, item) => {
      const group = item[key];
      groups[group] = groups[group] || [];
      groups[group].push(item);
      return groups;
    }, {});
  }

  // Debounce function
  static debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  // Throttle function
  static throttle(func, limit) {
    let inThrottle;
    return function(...args) {
      if (!inThrottle) {
        func.apply(this, args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  // Generate unique ID
  static generateUniqueId(prefix = '') {
    return `${prefix}${Date.now()}${Math.random().toString(36).substr(2, 9)}`;
  }

  // Calculate percentage
  static calculatePercentage(part, total) {
    if (total === 0) return 0;
    return Math.round((part / total) * 100);
  }

  // Sleep function
  static sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Retry function with exponential backoff
  static async retryWithBackoff(operation, maxRetries = 3, baseDelay = 1000) {
    let lastError;
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        if (attempt < maxRetries - 1) {
          const delay = baseDelay * Math.pow(2, attempt);
          await this.sleep(delay);
        }
      }
    }
    
    throw lastError;
  }
}

module.exports = Helpers;