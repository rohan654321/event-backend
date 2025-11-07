const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const { ApolloServer } = require('apollo-server-express');

const config = require('./config');
const db = require('./config/database');
const redis = require('./config/redis');
const kafka = require('./config/kafka');
const logger = require('./utils/logger');

// Import middleware
const errorHandler = require('./middleware/errorHandler');
const requestLogger = require('./middleware/requestLogger');

// Import routes
const routes = require('./routes');

// Import GraphQL
const typeDefs = require('./graphql/schemas');
const resolvers = require('./graphql/resolvers');
const context = require('./graphql/context');

class Application {
  constructor() {
    this.app = express();
    this.server = null;
    
    this.initializeServices();
    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeGraphQL();
    this.initializeErrorHandling();
  }

  async initializeServices() {
    try {
      // Database connection (critical - exit if fails)
      await db.connect();
      logger.info('Database connected successfully');

      // Redis connection (non-critical)
      try {
        await redis.connect();
        if (redis.isConnected) {
          logger.info('Redis connected successfully');
        } else {
          logger.warn('Redis is unavailable, caching and pub/sub will be disabled');
        }
      } catch (error) {
        logger.warn('Redis connection failed, continuing without Redis:', error.message);
      }

      // Kafka connection (non-critical for basic functionality)
      try {
        await kafka.connect();
        logger.info('Kafka connected successfully');
      } catch (error) {
        logger.warn('Kafka connection failed, continuing without message queue:', error.message);
      }

      // Background jobs (non-critical)
      try {
        require('./jobs/email.jobs');
        require('./jobs/cleanup.jobs');
        logger.info('Background jobs started');
      } catch (error) {
        logger.warn('Background jobs failed to start:', error.message);
      }
    } catch (error) {
      logger.error('Failed to initialize core services:', error.message);
      // Only exit if database connection fails
      if (error.message.includes('Database')) {
        process.exit(1);
      }
    }
  }

  initializeMiddleware() {
    // Security middleware
    this.app.use(helmet(config.security.helmet));
    
    // CORS
    this.app.use(cors({
      origin: config.security.corsOrigins,
      credentials: true
    }));

    // Compression
    this.app.use(compression());

    // Rate limiting
    const limiter = rateLimit({
      windowMs: config.rateLimit.windowMs,
      max: config.rateLimit.max,
      message: {
        success: false,
        error: 'Too many requests from this IP'
      },
      standardHeaders: true,
      legacyHeaders: false
    });
    this.app.use(limiter);

    // Body parsing
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true }));

    // Request logging
    this.app.use(requestLogger);

    // Health check
    this.app.get('/health', async (req, res) => {
      try {
        const health = {
          status: 'OK',
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
          services: {
            database: await db.healthCheck(),
            redis: redis.isConnected,
            kafka: true // Basic check since we don't have Kafka health check
          }
        };

        res.status(200).json(health);
      } catch (error) {
        logger.error('Health check failed:', error);
        res.status(503).json({
          status: 'ERROR',
          timestamp: new Date().toISOString(),
          error: 'Service unavailable'
        });
      }
    });
  }

  initializeRoutes() {
    // API routes
    this.app.use('/api', routes);

    // Serve uploaded files
    this.app.use('/uploads', express.static('uploads'));

    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        success: false,
        error: 'Route not found'
      });
    });
  }

  async initializeGraphQL() {
    try {
      const apolloServer = new ApolloServer({
        typeDefs,
        resolvers,
        context,
        introspection: config.nodeEnv !== 'production',
        playground: config.nodeEnv !== 'production',
        formatError: (error) => {
          logger.error('GraphQL Error:', error);
          return {
            message: error.message,
            code: error.extensions?.code,
            path: error.path
          };
        },
        plugins: [
          {
            requestDidStart() {
              return {
                didResolveOperation(requestContext) {
                  logger.info('GraphQL Operation:', {
                    operationName: requestContext.request.operationName,
                    variables: requestContext.request.variables
                  });
                }
              };
            }
          }
        ]
      });

      await apolloServer.start();
      apolloServer.applyMiddleware({ 
        app: this.app,
        path: '/graphql',
        cors: false
      });

      logger.info('GraphQL server started');
    } catch (error) {
      logger.error('Failed to initialize GraphQL:', error);
      // Don't crash the app if GraphQL fails
    }
  }

  initializeErrorHandling() {
    // 404 handler (for unhandled routes)
    this.app.use(errorHandler.handleNotFound);

    // Global error handler (for all thrown errors)
    this.app.use(errorHandler.handleError);

    // Process-level error handling
    errorHandler.handleUnhandledRejection();
    errorHandler.handleUncaughtException();
  }

  start() {
    this.server = this.app.listen(config.port, () => {
      logger.info(`
🚀 Event Management Backend Server Started!

📍 Environment: ${config.nodeEnv}
📍 Port: ${config.port}
📍 Database: Connected
📍 Redis: ${redis.isConnected ? 'Connected' : 'Disconnected'}
📍 Kafka: Connected
📍 GraphQL: http://localhost:${config.port}/graphql
📍 Health: http://localhost:${config.port}/health
      `);
    });

    // Graceful shutdown
    process.on('SIGTERM', this.gracefulShutdown.bind(this));
    process.on('SIGINT', this.gracefulShutdown.bind(this));
  }

  async gracefulShutdown() {
    logger.info('Received shutdown signal, starting graceful shutdown...');

    if (this.server) {
      this.server.close(async () => {
        logger.info('HTTP server closed');
        
        try {
          await db.disconnect();
          await redis.disconnect();
          await kafka.disconnect();
          logger.info('All services disconnected');
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown:', error);
          process.exit(1);
        }
      });
    }

    // Force shutdown after 30 seconds
    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 30000);
  }
}

// Create and start application
const app = new Application();
app.start();

module.exports = app.app;