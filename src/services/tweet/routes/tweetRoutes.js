import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pgPool } from '../../../shared/database.js';
import { authenticateRequest } from '../../../shared/auth.js';
import { validateRequest, tweetSchemas } from '../../../shared/validation.js';
import { publishMessage } from '../../../shared/messageQueue.js';
import { createCircuitBreaker } from '../../../shared/resilience.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Create tweet
router.post('/', 
  authenticateRequest,
  validateRequest(tweetSchemas.create),
  async (req, res) => {
    const client = await pgPool.connect();
    
    try {
      await client.query('BEGIN');
      
      const { content, mediaIds, replyToId, visibility } = req.validatedData;
      const tweetId = uuidv4();
      const userId = req.user.userId;
      
      // Insert tweet
      const result = await client.query(`
        INSERT INTO tweets (
          id, user_id, content, reply_to_id, visibility, created_at
        ) VALUES ($1, $2, $3, $4, $5, NOW())
        RETURNING id, content, visibility, created_at
      `, [tweetId, userId, content, replyToId, visibility]);
      
      // Handle media attachments
      if (mediaIds && mediaIds.length > 0) {
        const mediaValues = mediaIds.map(mediaId => 
          `('${uuidv4()}', '${tweetId}', '${mediaId}', NOW())`
        ).join(',');
        
        await client.query(`
          INSERT INTO tweet_media (id, tweet_id, media_id, created_at)
          VALUES ${mediaValues}
        `);
      }
      
      // Update user tweet count
      await client.query(
        'UPDATE users SET tweets_count = tweets_count + 1 WHERE id = $1',
        [userId]
      );
      
      await client.query('COMMIT');
      
      const tweet = result.rows[0];
      
      // Publish tweet creation event
      await publishMessage('tweet.events', 'tweet.created', {
        tweetId: tweet.id,
        userId,
        content: tweet.content,
        replyToId,
        visibility: tweet.visibility,
        timestamp: new Date().toISOString()
      });
      
      res.status(201).json({ tweet });
      
    } catch (error) {
      await client.query('ROLLBACK');
      logger.error('Tweet creation failed:', error);
      res.status(500).json({ error: 'Failed to create tweet' });
    } finally {
      client.release();
    }
  }
);

// Get tweet by ID
const getTweetById = createCircuitBreaker(async (tweetId, userId = null) => {
  const result = await pgPool.query(`
    SELECT t.id, t.content, t.reply_to_id, t.visibility, t.created_at,
           u.username, u.first_name, u.last_name, u.profile_image_url, u.verified,
           t.likes_count, t.retweets_count, t.replies_count,
           CASE WHEN l.user_id IS NOT NULL THEN true ELSE false END as is_liked,
           CASE WHEN r.user_id IS NOT NULL THEN true ELSE false END as is_retweeted
    FROM tweets t
    JOIN users u ON t.user_id = u.id
    LEFT JOIN likes l ON t.id = l.tweet_id AND l.user_id = $2
    LEFT JOIN retweets r ON t.id = r.tweet_id AND r.user_id = $2
    WHERE t.id = $1 AND u.is_active = true
  `, [tweetId, userId]);
  
  return result.rows[0];
});

router.get('/:id', async (req, res) => {
  try {
    const tweetId = req.params.id;
    const userId = req.user?.userId || null;
    
    const tweet = await getTweetById(tweetId, userId);
    
    if (!tweet) {
      return res.status(404).json({ error: 'Tweet not found' });
    }
    
    res.json({ tweet });
    
  } catch (error) {
    logger.error('Get tweet failed:', error);
    res.status(500).json({ error: 'Failed to fetch tweet' });
  }
});

// Get user tweets
router.get('/user/:username', async (req, res) => {
  try {
    const { username } = req.params;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const userId = req.user?.userId || null;
    
    const result = await pgPool.query(`
      SELECT t.id, t.content, t.reply_to_id, t.visibility, t.created_at,
             u.username, u.first_name, u.last_name, u.profile_image_url, u.verified,
             t.likes_count, t.retweets_count, t.replies_count,
             CASE WHEN l.user_id IS NOT NULL THEN true ELSE false END as is_liked,
             CASE WHEN r.user_id IS NOT NULL THEN true ELSE false END as is_retweeted
      FROM tweets t
      JOIN users u ON t.user_id = u.id
      LEFT JOIN likes l ON t.id = l.tweet_id AND l.user_id = $3
      LEFT JOIN retweets r ON t.id = r.tweet_id AND r.user_id = $3
      WHERE u.username = $1 AND u.is_active = true
        AND (t.visibility = 'public' OR t.user_id = $3)
      ORDER BY t.created_at DESC
      LIMIT $2 OFFSET $4
    `, [username, limit, userId, offset]);
    
    res.json({ 
      tweets: result.rows,
      pagination: { limit, offset }
    });
    
  } catch (error) {
    logger.error('Get user tweets failed:', error);
    res.status(500).json({ error: 'Failed to fetch tweets' });
  }
});

// Delete tweet
router.delete('/:id', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await client.query('BEGIN');
    
    const tweetId = req.params.id;
    const userId = req.user.userId;
    
    // Check if tweet exists and user owns it
    const tweetCheck = await client.query(
      'SELECT id, user_id FROM tweets WHERE id = $1',
      [tweetId]
    );
    
    if (tweetCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Tweet not found' });
    }
    
    if (tweetCheck.rows[0].user_id !== userId) {
      return res.status(403).json({ error: 'Not authorized to delete this tweet' });
    }
    
    // Delete tweet and related data
    await client.query('DELETE FROM tweet_media WHERE tweet_id = $1', [tweetId]);
    await client.query('DELETE FROM likes WHERE tweet_id = $1', [tweetId]);
    await client.query('DELETE FROM retweets WHERE tweet_id = $1', [tweetId]);
    await client.query('DELETE FROM tweets WHERE id = $1', [tweetId]);
    
    // Update user tweet count
    await client.query(
      'UPDATE users SET tweets_count = tweets_count - 1 WHERE id = $1',
      [userId]
    );
    
    await client.query('COMMIT');
    
    // Publish tweet deletion event
    await publishMessage('tweet.events', 'tweet.deleted', {
      tweetId,
      userId,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Tweet deleted successfully' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Tweet deletion failed:', error);
    res.status(500).json({ error: 'Failed to delete tweet' });
  } finally {
    client.release();
  }
});

export default router;