// src/utils/pagination.js
class PaginationUtils {
  // Default pagination options
  static defaultOptions = {
    page: 1,
    limit: 20,
    maxLimit: 100,
    sort: 'createdAt',
    order: 'desc'
  };

  // Parse pagination parameters from request query
  static parsePagination(query = {}) {
    const {
      page = this.defaultOptions.page,
      limit = this.defaultOptions.limit,
      sort = this.defaultOptions.sort,
      order = this.defaultOptions.order
    } = query;

    const parsedPage = Math.max(1, parseInt(page));
    const parsedLimit = Math.min(
      this.defaultOptions.maxLimit,
      Math.max(1, parseInt(limit))
    );
    const parsedOrder = order.toLowerCase() === 'asc' ? 'asc' : 'desc';

    // Validate and sanitize sort field
    const allowedSortFields = [
      'createdAt', 'updatedAt', 'name', 'title', 'startDate', 'endDate',
      'price', 'rating', 'votes', 'bookedAt', 'startTime'
    ];
    const parsedSort = allowedSortFields.includes(sort) ? sort : this.defaultOptions.sort;

    return {
      page: parsedPage,
      limit: parsedLimit,
      skip: (parsedPage - 1) * parsedLimit,
      sort: parsedSort,
      order: parsedOrder
    };
  }

  // Generate pagination response
  static generatePaginationResponse(data, total, pagination) {
    const { page, limit } = pagination;
    const pages = Math.ceil(total / limit);
    const hasNext = page < pages;
    const hasPrev = page > 1;

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        pages,
        hasNext,
        hasPrev,
        nextPage: hasNext ? page + 1 : null,
        prevPage: hasPrev ? page - 1 : null
      }
    };
  }

  // Generate Prisma orderBy object
  static generateOrderBy(sort, order) {
    return { [sort]: order };
  }

  // Generate pagination metadata for response headers
  static generatePaginationHeaders(pagination, total) {
    const { page, limit } = pagination;
    const pages = Math.ceil(total / limit);

    return {
      'X-Pagination-Page': page.toString(),
      'X-Pagination-Limit': limit.toString(),
      'X-Pagination-Total': total.toString(),
      'X-Pagination-Pages': pages.toString(),
      'X-Pagination-Has-Next': (page < pages).toString(),
      'X-Pagination-Has-Prev': (page > 1).toString()
    };
  }

  // Generate cursor-based pagination (for GraphQL)
  static generateCursorPagination(first = 20, after = null, before = null) {
    const limit = Math.min(first, this.defaultOptions.maxLimit);
    
    return {
      take: limit,
      skip: after || before ? 1 : 0,
      cursor: after ? { id: after } : before ? { id: before } : undefined,
      orderBy: { id: 'asc' }
    };
  }

  // Generate cursor-based pagination response
  static generateCursorPaginationResponse(data, hasNextPage, hasPreviousPage, startCursor, endCursor) {
    const edges = data.map(item => ({
      node: item,
      cursor: item.id
    }));

    const pageInfo = {
      hasNextPage,
      hasPreviousPage,
      startCursor: edges.length > 0 ? edges[0].cursor : null,
      endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null
    };

    return {
      edges,
      pageInfo,
      totalCount: data.length
    };
  }

  // Generate search filters with pagination
  static generateSearchFilters(searchQuery, searchFields) {
    if (!searchQuery || !searchFields.length) {
      return {};
    }

    const searchConditions = searchFields.map(field => ({
      [field]: {
        contains: searchQuery,
        mode: 'insensitive'
      }
    }));

    return {
      OR: searchConditions
    };
  }

  // Generate date range filters
  static generateDateRangeFilters(startDate, endDate, dateField = 'createdAt') {
    const filters = {};

    if (startDate) {
      filters[dateField] = {
        ...filters[dateField],
        gte: new Date(startDate)
      };
    }

    if (endDate) {
      filters[dateField] = {
        ...filters[dateField],
        lte: new Date(endDate)
      };
    }

    return filters;
  }

  // Generate filter conditions for different field types
  static generateFilterConditions(filters) {
    const conditions = {};

    for (const [field, value] of Object.entries(filters)) {
      if (value === undefined || value === null) continue;

      if (Array.isArray(value)) {
        // Handle array filters (IN condition)
        conditions[field] = { in: value };
      } else if (typeof value === 'boolean') {
        // Handle boolean filters
        conditions[field] = value;
      } else if (typeof value === 'number') {
        // Handle number filters
        conditions[field] = value;
      } else if (typeof value === 'string') {
        // Handle string filters (contains with case insensitive)
        conditions[field] = {
          contains: value,
          mode: 'insensitive'
        };
      } else if (value instanceof Date) {
        // Handle date filters
        conditions[field] = value;
      } else if (typeof value === 'object') {
        // Handle complex filters (gte, lte, etc.)
        conditions[field] = value;
      }
    }

    return conditions;
  }

  // Combine multiple filter conditions
  static combineFilters(...filters) {
    const combined = { AND: [] };

    filters.forEach(filter => {
      if (filter && Object.keys(filter).length > 0) {
        combined.AND.push(filter);
      }
    });

    // If no filters, return empty object
    if (combined.AND.length === 0) {
      return {};
    }

    // If only one filter, return it directly
    if (combined.AND.length === 1) {
      return combined.AND[0];
    }

    return combined;
  }

  // Validate pagination parameters
  static validatePagination(params) {
    const errors = [];

    if (params.page && (isNaN(params.page) || params.page < 1)) {
      errors.push('Page must be a positive integer');
    }

    if (params.limit && (isNaN(params.limit) || params.limit < 1 || params.limit > this.defaultOptions.maxLimit)) {
      errors.push(`Limit must be between 1 and ${this.defaultOptions.maxLimit}`);
    }

    if (params.order && !['asc', 'desc'].includes(params.order.toLowerCase())) {
      errors.push('Order must be either "asc" or "desc"');
    }

    return errors;
  }

  // Generate cache key for paginated queries
  static generateCacheKey(baseKey, filters, pagination) {
    const filterString = JSON.stringify(filters);
    const paginationString = JSON.stringify(pagination);
    return `${baseKey}:${Buffer.from(filterString).toString('base64')}:${Buffer.from(paginationString).toString('base64')}`;
  }

  // Calculate offset for infinite scroll
  static calculateInfiniteScrollOffset(currentItems, itemsPerPage) {
    return Math.floor(currentItems / itemsPerPage) + 1;
  }

  // Generate response for infinite scroll
  static generateInfiniteScrollResponse(data, hasMore, total) {
    return {
      data,
      hasMore,
      total,
      nextOffset: hasMore ? data.length : null
    };
  }
}

module.exports = PaginationUtils;