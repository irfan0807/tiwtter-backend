import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pgPool } from '../../shared/database.js';
import { authenticateRequest } from '../../shared/auth.js';
import { createRateLimiter } from '../../shared/resilience.js';
import logger from '../../shared/logger.js';
import tweetRoutes from './routes/tweetRoutes.js';
import engagementRoutes from './routes/engagementRoutes.js';

const app = express();
const PORT = process.env.TWEET_SERVICE_PORT || 3002;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Rate limiting
const tweetLimiter = createRateLimiter('tweet_service', 50, 60); // 50 requests per minute

app.use(async (req, res, next) => {
  try {
    await tweetLimiter.consume(req.ip);
    next();
  } catch (error) {
    res.status(429).json({ error: 'Rate limit exceeded' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'tweet-service',
    timestamp: new Date().toISOString()
  });
});

// Routes
app.use('/api/tweets', tweetRoutes);
app.use('/api/engagement', engagementRoutes);

// Error handling
app.use((error, req, res, next) => {
  logger.error('Tweet service error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    requestId: req.headers['x-request-id']
  });
});

app.listen(PORT, () => {
  logger.info(`Tweet service running on port ${PORT}`);
});

export default app;