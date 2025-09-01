import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { redis, pgPool } from '../../shared/database.js';
import { authenticateRequest } from '../../shared/auth.js';
import { createCircuitBreaker } from '../../shared/resilience.js';
import { kafkaConsumer } from '../../shared/messageQueue.js';
import logger from '../../shared/logger.js';
import timelineRoutes from './routes/timelineRoutes.js';
import './consumers/timelineConsumer.js';

const app = express();
const PORT = process.env.TIMELINE_SERVICE_PORT || 3003;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'timeline-service',
    timestamp: new Date().toISOString()
  });
});

// Routes
app.use('/api/timeline', timelineRoutes);

// Error handling
app.use((error, req, res, next) => {
  logger.error('Timeline service error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  logger.info(`Timeline service running on port ${PORT}`);
});

export default app;