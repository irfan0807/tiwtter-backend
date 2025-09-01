import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import { authenticateRequest } from '../../shared/auth.js';
import { createRateLimiter } from '../../shared/resilience.js';
import logger from '../../shared/logger.js';
import mediaRoutes from './routes/mediaRoutes.js';

const app = express();
const PORT = process.env.MEDIA_SERVICE_PORT || 3006;

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB limit
    files: 4 // Maximum 4 files per upload
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'video/mp4', 'video/webm'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'), false);
    }
  }
});

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Rate limiting for uploads
const uploadLimiter = createRateLimiter('media_upload', 10, 300); // 10 uploads per 5 minutes

// Routes
app.use('/api/media', upload.array('files', 4), async (req, res, next) => {
  try {
    if (req.files && req.files.length > 0) {
      await uploadLimiter.consume(req.user?.userId || req.ip);
    }
    next();
  } catch (error) {
    res.status(429).json({ error: 'Upload rate limit exceeded' });
  }
}, mediaRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'healthy',
    service: 'media-service',
    timestamp: new Date().toISOString()
  });
});

// Error handling
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File too large' });
    }
    if (error.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: 'Too many files' });
    }
  }
  
  logger.error('Media service error:', error);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  logger.info(`Media service running on port ${PORT}`);
});

export default app;