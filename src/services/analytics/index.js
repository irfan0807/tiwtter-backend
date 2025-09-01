import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { connectMongoDB } from '../../shared/database.js';
import { authenticateRequest, authorizeRoles } from '../../shared/auth.js';
import logger from '../../shared/logger.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import metricsRoutes from './routes/metricsRoutes.js';
import './consumers/analyticsConsumer.js';

const app = express();
const PORT = process.env.ANALYTICS_SERVICE_PORT || 3005;

// Connect to MongoDB
await connectMongoDB();

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'analytics-service',
    timestamp: new Date().toISOString()
  });
});

// Routes
app.use('/api/analytics', analyticsRoutes);
app.use('/api/metrics', metricsRoutes);

// Error handling
app.use((error, req, res, next) => {
  logger.error('Analytics service error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  logger.info(`Analytics service running on port ${PORT}`);
});

export default app;