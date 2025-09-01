import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { authenticateRequest } from '../shared/auth.js';
import { createRateLimiter } from '../shared/resilience.js';
import graphqlServer from './graphql/server.js';
import logger from '../shared/logger.js';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Global rate limiting
const globalLimiter = createRateLimiter('global', 1000, 60); // 1000 requests per minute

app.use(async (req, res, next) => {
  try {
    await globalLimiter.consume(req.ip);
    next();
  } catch (error) {
    res.status(429).json({ error: 'Global rate limit exceeded' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'api-gateway',
    timestamp: new Date().toISOString()
  });
});

// Service proxies
const createServiceProxy = (target, pathRewrite = {}) => {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathRewrite,
    onError: (err, req, res) => {
      logger.error('Proxy error:', err);
      res.status(503).json({ error: 'Service temporarily unavailable' });
    }
  });
};

// Route to microservices
app.use('/api/auth', createServiceProxy(process.env.USER_SERVICE_URL));
app.use('/api/users', createServiceProxy(process.env.USER_SERVICE_URL));
app.use('/api/profile', createServiceProxy(process.env.USER_SERVICE_URL));
app.use('/api/tweets', createServiceProxy(process.env.TWEET_SERVICE_URL));
app.use('/api/engagement', createServiceProxy(process.env.TWEET_SERVICE_URL));
app.use('/api/timeline', createServiceProxy(process.env.TIMELINE_SERVICE_URL));
app.use('/api/notifications', createServiceProxy(process.env.NOTIFICATION_SERVICE_URL));
app.use('/api/analytics', createServiceProxy(process.env.ANALYTICS_SERVICE_URL));
app.use('/api/metrics', createServiceProxy(process.env.ANALYTICS_SERVICE_URL));
app.use('/api/media', createServiceProxy(process.env.MEDIA_SERVICE_URL));

// GraphQL endpoint
await graphqlServer.start();
app.use('/graphql', graphqlServer.getMiddleware());

// Error handling
app.use((error, req, res, next) => {
  logger.error('Gateway error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  logger.info(`API Gateway running on port ${PORT}`);
  logger.info('Available endpoints:');
  logger.info('  REST API: http://localhost:3000/api');
  logger.info('  GraphQL: http://localhost:3000/graphql');
});

export default app;