import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { createRateLimiter } from './resilience.js';
import logger from './logger.js';

const authLimiter = createRateLimiter('auth', 5, 900); // 5 attempts per 15 minutes

export const hashPassword = async (password) => {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
};

export const comparePassword = async (password, hash) => {
  return bcrypt.compare(password, hash);
};

export const generateToken = (payload) => {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN,
    issuer: 'twitter-backend',
    audience: 'twitter-client'
  });
};

export const verifyToken = (token) => {
  return jwt.verify(token, process.env.JWT_SECRET);
};

export const authenticateRequest = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ error: 'Access token required' });
    }
    
    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch (error) {
    logger.error('Authentication failed:', error);
    res.status(401).json({ error: 'Invalid token' });
  }
};

export const authorizeRoles = (roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    
    next();
  };
};

export const rateLimitAuth = async (req, res, next) => {
  try {
    const key = req.ip;
    await authLimiter.consume(key);
    next();
  } catch (error) {
    res.status(429).json({ 
      error: 'Too many authentication attempts',
      retryAfter: Math.round(error.msBeforeNext / 1000) || 1
    });
  }
};