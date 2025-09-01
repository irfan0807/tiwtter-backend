import express from 'express';
import { pgPool } from '../../../shared/database.js';
import { authenticateRequest } from '../../../shared/auth.js';
import { validateRequest, userSchemas } from '../../../shared/validation.js';
import { publishMessage } from '../../../shared/messageQueue.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Get current user profile
router.get('/me', authenticateRequest, async (req, res) => {
  try {
    const result = await pgPool.query(`
      SELECT id, email, username, first_name, last_name, bio, location, 
             website, profile_image_url, cover_image_url, followers_count, 
             following_count, tweets_count, verified, created_at, last_login
      FROM users WHERE id = $1
    `, [req.user.userId]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    res.json({ user: result.rows[0] });
    
  } catch (error) {
    logger.error('Get profile failed:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Update user profile
router.put('/me', 
  authenticateRequest,
  validateRequest(userSchemas.updateProfile),
  async (req, res) => {
    try {
      const userId = req.user.userId;
      const { firstName, lastName, bio, location, website } = req.validatedData;
      
      const result = await pgPool.query(`
        UPDATE users SET 
          first_name = COALESCE($1, first_name),
          last_name = COALESCE($2, last_name),
          bio = COALESCE($3, bio),
          location = COALESCE($4, location),
          website = COALESCE($5, website),
          updated_at = NOW()
        WHERE id = $6
        RETURNING id, email, username, first_name, last_name, bio, 
                  location, website, profile_image_url
      `, [firstName, lastName, bio, location, website, userId]);
      
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'User not found' });
      }
      
      // Publish profile update event
      await publishMessage('user.events', 'user.profile.updated', {
        userId,
        changes: req.validatedData,
        timestamp: new Date().toISOString()
      });
      
      res.json({ user: result.rows[0] });
      
    } catch (error) {
      logger.error('Profile update failed:', error);
      res.status(500).json({ error: 'Failed to update profile' });
    }
  }
);

// Get user followers
router.get('/me/followers', authenticateRequest, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    
    const result = await pgPool.query(`
      SELECT u.id, u.username, u.first_name, u.last_name, 
             u.profile_image_url, u.verified, f.created_at as followed_at
      FROM follows f
      JOIN users u ON f.follower_id = u.id
      WHERE f.followee_id = $1 AND u.is_active = true
      ORDER BY f.created_at DESC
      LIMIT $2 OFFSET $3
    `, [req.user.userId, limit, offset]);
    
    res.json({ 
      followers: result.rows,
      pagination: { limit, offset }
    });
    
  } catch (error) {
    logger.error('Get followers failed:', error);
    res.status(500).json({ error: 'Failed to fetch followers' });
  }
});

// Get user following
router.get('/me/following', authenticateRequest, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    
    const result = await pgPool.query(`
      SELECT u.id, u.username, u.first_name, u.last_name, 
             u.profile_image_url, u.verified, f.created_at as followed_at
      FROM follows f
      JOIN users u ON f.followee_id = u.id
      WHERE f.follower_id = $1 AND u.is_active = true
      ORDER BY f.created_at DESC
      LIMIT $2 OFFSET $3
    `, [req.user.userId, limit, offset]);
    
    res.json({ 
      following: result.rows,
      pagination: { limit, offset }
    });
    
  } catch (error) {
    logger.error('Get following failed:', error);
    res.status(500).json({ error: 'Failed to fetch following' });
  }
});

export default router;