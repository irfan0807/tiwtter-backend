import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { createServer } from 'http';
import { authenticateRequest } from '../../shared/auth.js';
import logger from '../../shared/logger.js';
import notificationRoutes from './routes/notificationRoutes.js';
import './consumers/notificationConsumer.js';

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.NOTIFICATION_SERVICE_PORT || 3004;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'notification-service',
    timestamp: new Date().toISOString()
  });
});

// Routes
app.use('/api/notifications', notificationRoutes);

// WebSocket authentication middleware
io.use((socket, next) => {
  try {
    const token = socket.handshake.auth.token;
    const decoded = verifyToken(token);
    socket.userId = decoded.userId;
    next();
  } catch (error) {
    next(new Error('Authentication failed'));
  }
});

// WebSocket connection handling
io.on('connection', (socket) => {
  logger.info(`User ${socket.userId} connected to notifications`);
  
  // Join user-specific room for targeted notifications
  socket.join(`user:${socket.userId}`);
  
  socket.on('disconnect', () => {
    logger.info(`User ${socket.userId} disconnected from notifications`);
  });
});

// Export io for use in notification routes
export { io };

// Error handling
app.use((error, req, res, next) => {
  logger.error('Notification service error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

server.listen(PORT, () => {
  logger.info(`Notification service running on port ${PORT}`);
});

export default app;