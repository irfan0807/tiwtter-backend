import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pgPool } from '../../../shared/database.js';
import { authenticateRequest } from '../../../shared/auth.js';
import { publishMessage } from '../../../shared/messageQueue.js';
import { createRateLimiter } from '../../../shared/resilience.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Rate limiting for engagement actions
const likeLimiter = createRateLimiter('likes', 60, 60); // 60 likes per minute
const retweetLimiter = createRateLimiter('retweets', 30, 60); // 30 retweets per minute

// Like a tweet
router.post('/like/:tweetId', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await likeLimiter.consume(req.user.userId);
    await client.query('BEGIN');
    
    const { tweetId } = req.params;
    const userId = req.user.userId;
    
    // Check if tweet exists
    const tweetCheck = await client.query('SELECT id FROM tweets WHERE id = $1', [tweetId]);
    if (tweetCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Tweet not found' });
    }
    
    // Check if already liked
    const existingLike = await client.query(
      'SELECT id FROM likes WHERE user_id = $1 AND tweet_id = $2',
      [userId, tweetId]
    );
    
    if (existingLike.rows.length > 0) {
      return res.status(409).json({ error: 'Tweet already liked' });
    }
    
    // Create like
    await client.query(
      'INSERT INTO likes (id, user_id, tweet_id, created_at) VALUES ($1, $2, $3, NOW())',
      [uuidv4(), userId, tweetId]
    );
    
    // Update like count
    await client.query(
      'UPDATE tweets SET likes_count = likes_count + 1 WHERE id = $1',
      [tweetId]
    );
    
    await client.query('COMMIT');
    
    // Publish like event
    await publishMessage('tweet.events', 'tweet.liked', {
      tweetId,
      userId,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Tweet liked successfully' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.remainingPoints !== undefined) {
      return res.status(429).json({ error: 'Like rate limit exceeded' });
    }
    logger.error('Like tweet failed:', error);
    res.status(500).json({ error: 'Failed to like tweet' });
  } finally {
    client.release();
  }
});

// Unlike a tweet
router.delete('/like/:tweetId', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await client.query('BEGIN');
    
    const { tweetId } = req.params;
    const userId = req.user.userId;
    
    const result = await client.query(
      'DELETE FROM likes WHERE user_id = $1 AND tweet_id = $2 RETURNING id',
      [userId, tweetId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Like not found' });
    }
    
    // Update like count
    await client.query(
      'UPDATE tweets SET likes_count = likes_count - 1 WHERE id = $1',
      [tweetId]
    );
    
    await client.query('COMMIT');
    
    // Publish unlike event
    await publishMessage('tweet.events', 'tweet.unliked', {
      tweetId,
      userId,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Tweet unliked successfully' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Unlike tweet failed:', error);
    res.status(500).json({ error: 'Failed to unlike tweet' });
  } finally {
    client.release();
  }
});

// Retweet
router.post('/retweet/:tweetId', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await retweetLimiter.consume(req.user.userId);
    await client.query('BEGIN');
    
    const { tweetId } = req.params;
    const userId = req.user.userId;
    
    // Check if tweet exists
    const tweetCheck = await client.query('SELECT id, user_id FROM tweets WHERE id = $1', [tweetId]);
    if (tweetCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Tweet not found' });
    }
    
    // Can't retweet own tweet
    if (tweetCheck.rows[0].user_id === userId) {
      return res.status(400).json({ error: 'Cannot retweet your own tweet' });
    }
    
    // Check if already retweeted
    const existingRetweet = await client.query(
      'SELECT id FROM retweets WHERE user_id = $1 AND tweet_id = $2',
      [userId, tweetId]
    );
    
    if (existingRetweet.rows.length > 0) {
      return res.status(409).json({ error: 'Tweet already retweeted' });
    }
    
    // Create retweet
    await client.query(
      'INSERT INTO retweets (id, user_id, tweet_id, created_at) VALUES ($1, $2, $3, NOW())',
      [uuidv4(), userId, tweetId]
    );
    
    // Update retweet count
    await client.query(
      'UPDATE tweets SET retweets_count = retweets_count + 1 WHERE id = $1',
      [tweetId]
    );
    
    await client.query('COMMIT');
    
    // Publish retweet event
    await publishMessage('tweet.events', 'tweet.retweeted', {
      tweetId,
      userId,
      originalAuthorId: tweetCheck.rows[0].user_id,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Tweet retweeted successfully' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.remainingPoints !== undefined) {
      return res.status(429).json({ error: 'Retweet rate limit exceeded' });
    }
    logger.error('Retweet failed:', error);
    res.status(500).json({ error: 'Failed to retweet' });
  } finally {
    client.release();
  }
});

export default router;