import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { pgPool } from '../../shared/database.js';
import { authenticateRequest, authorizeRoles, rateLimitAuth } from '../../shared/auth.js';
import { validateRequest, userSchemas } from '../../shared/validation.js';
import { createCircuitBreaker, createRateLimiter } from '../../shared/resilience.js';
import { publishMessage } from '../../shared/messageQueue.js';
import logger from '../../shared/logger.js';
import userRoutes from './routes/userRoutes.js';
import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';

const app = express();
const PORT = process.env.USER_SERVICE_PORT || 3001;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Rate limiting
const generalLimiter = createRateLimiter('user_service', 100, 60); // 100 requests per minute

app.use(async (req, res, next) => {
  try {
    await generalLimiter.consume(req.ip);
    next();
  } catch (error) {
    res.status(429).json({ error: 'Rate limit exceeded' });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'user-service',
    timestamp: new Date().toISOString()
  });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/profile', profileRoutes);

// Error handling middleware
app.use((error, req, res, next) => {
  logger.error('User service error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    requestId: req.headers['x-request-id']
  });
});

app.listen(PORT, () => {
  logger.info(`User service running on port ${PORT}`);
});

export default app;