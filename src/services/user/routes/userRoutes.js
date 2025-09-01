import express from 'express';
import { pgPool } from '../../../shared/database.js';
import { authenticateRequest, authorizeRoles } from '../../../shared/auth.js';
import { createCircuitBreaker } from '../../../shared/resilience.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Get user by ID
const getUserById = createCircuitBreaker(async (userId) => {
  const result = await pgPool.query(`
    SELECT id, email, username, first_name, last_name, bio, location, 
           website, profile_image_url, followers_count, following_count, 
           tweets_count, created_at, last_login
    FROM users WHERE id = $1 AND is_active = true
  `, [userId]);
  
  return result.rows[0];
});

router.get('/:id', async (req, res) => {
  try {
    const user = await getUserById(req.params.id);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    res.json({ user });
  } catch (error) {
    logger.error('Get user failed:', error);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// Search users
router.get('/search/:query', authenticateRequest, async (req, res) => {
  try {
    const { query } = req.params;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    
    const result = await pgPool.query(`
      SELECT id, username, first_name, last_name, profile_image_url, verified
      FROM users 
      WHERE (username ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1)
        AND is_active = true
      ORDER BY followers_count DESC
      LIMIT $2 OFFSET $3
    `, [`%${query}%`, limit, offset]);
    
    res.json({ 
      users: result.rows,
      pagination: { limit, offset, total: result.rowCount }
    });
    
  } catch (error) {
    logger.error('User search failed:', error);
    res.status(500).json({ error: 'Search failed' });
  }
});

// Follow user
router.post('/:id/follow', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await client.query('BEGIN');
    
    const followerId = req.user.userId;
    const followeeId = req.params.id;
    
    if (followerId === followeeId) {
      return res.status(400).json({ error: 'Cannot follow yourself' });
    }
    
    // Check if already following
    const existing = await client.query(
      'SELECT id FROM follows WHERE follower_id = $1 AND followee_id = $2',
      [followerId, followeeId]
    );
    
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Already following this user' });
    }
    
    // Create follow relationship
    await client.query(
      'INSERT INTO follows (follower_id, followee_id, created_at) VALUES ($1, $2, NOW())',
      [followerId, followeeId]
    );
    
    // Update counts
    await client.query(
      'UPDATE users SET following_count = following_count + 1 WHERE id = $1',
      [followerId]
    );
    
    await client.query(
      'UPDATE users SET followers_count = followers_count + 1 WHERE id = $1',
      [followeeId]
    );
    
    await client.query('COMMIT');
    
    // Publish follow event
    await publishMessage('user.events', 'user.followed', {
      followerId,
      followeeId,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Successfully followed user' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Follow user failed:', error);
    res.status(500).json({ error: 'Failed to follow user' });
  } finally {
    client.release();
  }
});

// Unfollow user
router.delete('/:id/follow', authenticateRequest, async (req, res) => {
  const client = await pgPool.connect();
  
  try {
    await client.query('BEGIN');
    
    const followerId = req.user.userId;
    const followeeId = req.params.id;
    
    const result = await client.query(
      'DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2 RETURNING id',
      [followerId, followeeId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Follow relationship not found' });
    }
    
    // Update counts
    await client.query(
      'UPDATE users SET following_count = following_count - 1 WHERE id = $1',
      [followerId]
    );
    
    await client.query(
      'UPDATE users SET followers_count = followers_count - 1 WHERE id = $1',
      [followeeId]
    );
    
    await client.query('COMMIT');
    
    // Publish unfollow event
    await publishMessage('user.events', 'user.unfollowed', {
      followerId,
      followeeId,
      timestamp: new Date().toISOString()
    });
    
    res.json({ message: 'Successfully unfollowed user' });
    
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error('Unfollow user failed:', error);
    res.status(500).json({ error: 'Failed to unfollow user' });
  } finally {
    client.release();
  }
});

export default router;