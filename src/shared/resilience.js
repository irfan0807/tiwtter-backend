import CircuitBreaker from 'opossum';
import { RateLimiterRedis } from 'rate-limiter-flexible';
import { redis } from './database.js';
import logger from './logger.js';

// Circuit Breaker configuration
export const createCircuitBreaker = (asyncFunction, options = {}) => {
  const defaultOptions = {
    timeout: 5000,
    errorThresholdPercentage: 50,
    resetTimeout: 30000,
    rollingCountTimeout: 10000,
    rollingCountBuckets: 10,
    ...options
  };
  
  const breaker = new CircuitBreaker(asyncFunction, defaultOptions);
  
  breaker.on('open', () => logger.warn('Circuit breaker opened'));
  breaker.on('halfOpen', () => logger.info('Circuit breaker half-open'));
  breaker.on('close', () => logger.info('Circuit breaker closed'));
  
  return breaker;
};

// Rate Limiter configuration
export const createRateLimiter = (keyPrefix, points, duration) => {
  return new RateLimiterRedis({
    storeClient: redis,
    keyPrefix,
    points, // Number of requests
    duration, // Per duration in seconds
    blockDuration: 60, // Block for 60 seconds if limit exceeded
  });
};

// Retry logic with exponential backoff and jitter
export const retryWithBackoff = async (fn, maxRetries = 3, baseDelay = 1000) => {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === maxRetries) throw error;
      
      const delay = baseDelay * Math.pow(2, attempt - 1) + Math.random() * 1000;
      logger.warn(`Attempt ${attempt} failed, retrying in ${delay}ms:`, error.message);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
};

// Timeout wrapper
export const withTimeout = (promise, timeoutMs = 5000) => {
  const timeout = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Operation timed out')), timeoutMs);
  });
  
  return Promise.race([promise, timeout]);
};

// Bulkhead pattern - resource pool isolation
export class ResourcePool {
  constructor(name, maxConcurrency = 10) {
    this.name = name;
    this.maxConcurrency = maxConcurrency;
    this.currentConcurrency = 0;
    this.queue = [];
  }
  
  async execute(fn) {
    return new Promise((resolve, reject) => {
      const task = { fn, resolve, reject };
      
      if (this.currentConcurrency < this.maxConcurrency) {
        this.executeTask(task);
      } else {
        this.queue.push(task);
      }
    });
  }
  
  async executeTask(task) {
    this.currentConcurrency++;
    
    try {
      const result = await task.fn();
      task.resolve(result);
    } catch (error) {
      task.reject(error);
    } finally {
      this.currentConcurrency--;
      
      if (this.queue.length > 0) {
        const nextTask = this.queue.shift();
        this.executeTask(nextTask);
      }
    }
  }
}