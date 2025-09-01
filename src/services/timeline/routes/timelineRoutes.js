import express from 'express';
import { redis, pgPool } from '../../../shared/database.js';
import { authenticateRequest } from '../../../shared/auth.js';
import { createCircuitBreaker, retryWithBackoff } from '../../../shared/resilience.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Get user's home timeline (following + own tweets)
const getHomeTimeline = createCircuitBreaker(async (userId, limit, offset) => {
  const cacheKey = `timeline:home:${userId}:${limit}:${offset}`;
  
  // Check cache first
  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }
  
  // Query database
  const result = await pgPool.query(`
    WITH user_timeline AS (
      SELECT t.id, t.content, t.reply_to_id, t.visibility, t.created_at,
             t.likes_count, t.retweets_count, t.replies_count,
             u.username, u.first_name, u.last_name, u.profile_image_url, u.verified,
             'tweet' as type, t.user_id as author_id
      FROM tweets t
      JOIN users u ON t.user_id = u.id
      WHERE (t.user_id = $1 OR t.user_id IN (
        SELECT followee_id FROM follows WHERE follower_id = $1
      )) AND u.is_active = true AND t.visibility IN ('public', 'followers')
      
      UNION ALL
      
      SELECT t.id, t.content, t.reply_to_id, t.visibility, r.created_at,
             t.likes_count, t.retweets_count, t.replies_count,
             u.username, u.first_name, u.last_name, u.profile_image_url, u.verified,
             'retweet' as type, r.user_id as author_id
      FROM retweets r
      JOIN tweets t ON r.tweet_id = t.id
      JOIN users u ON t.user_id = u.id
      WHERE r.user_id IN (
        SELECT followee_id FROM follows WHERE follower_id = $1
      ) AND u.is_active = true
    )
    SELECT * FROM user_timeline
    ORDER BY created_at DESC
    LIMIT $2 OFFSET $3
  `, [userId, limit, offset]);
  
  // Cache for 5 minutes
  await redis.setex(cacheKey, 300, JSON.stringify(result.rows));
  
  return result.rows;
});

router.get('/home', authenticateRequest, async (req, res) => {
  try {
    const userId = req.user.userId;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    
    const timeline = await retryWithBackoff(() => 
      getHomeTimeline(userId, limit, offset)
    );
    
    res.json({ 
      timeline,
      pagination: { limit, offset }
    });
    
  } catch (error) {
    logger.error('Get home timeline failed:', error);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

// Get public timeline
const getPublicTimeline = createCircuitBreaker(async (limit, offset) => {
  const cacheKey = `timeline:public:${limit}:${offset}`;
  
  // Check cache first
  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }
  
  const result = await pgPool.query(`
    SELECT t.id, t.content, t.reply_to_id, t.created_at,
           t.likes_count, t.retweets_count, t.replies_count,
           u.username, u.first_name, u.last_name, u.profile_image_url, u.verified
    FROM tweets t
    JOIN users u ON t.user_id = u.id
    WHERE t.visibility = 'public' AND u.is_active = true
    ORDER BY t.created_at DESC
    LIMIT $1 OFFSET $2
  `, [limit, offset]);
  
  // Cache for 2 minutes
  await redis.setex(cacheKey, 120, JSON.stringify(result.rows));
  
  return result.rows;
});

router.get('/public', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    
    const timeline = await getPublicTimeline(limit, offset);
    
    res.json({ 
      timeline,
      pagination: { limit, offset }
    });
    
  } catch (error) {
    logger.error('Get public timeline failed:', error);
    res.status(500).json({ error: 'Failed to fetch public timeline' });
  }
});

// Invalidate timeline cache when new content is posted
export const invalidateTimelineCache = async (userId) => {
  try {
    const pattern = `timeline:home:${userId}:*`;
    const keys = await redis.keys(pattern);
    
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    
    logger.info(`Invalidated timeline cache for user ${userId}`);
  } catch (error) {
    logger.error('Cache invalidation failed:', error);
  }
};

export default router;