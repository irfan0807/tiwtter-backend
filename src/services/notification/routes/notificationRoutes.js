import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { pgPool } from '../../../shared/database.js';
import { authenticateRequest } from '../../../shared/auth.js';
import { createCircuitBreaker } from '../../../shared/resilience.js';
import { io } from '../index.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Get user notifications
const getUserNotifications = createCircuitBreaker(async (userId, limit, offset) => {
  const result = await pgPool.query(`
    SELECT n.id, n.type, n.title, n.message, n.data, n.read, n.created_at,
           u.username, u.first_name, u.last_name, u.profile_image_url
    FROM notifications n
    LEFT JOIN users u ON n.actor_id = u.id
    WHERE n.user_id = $1
    ORDER BY n.created_at DESC
    LIMIT $2 OFFSET $3
  `, [userId, limit, offset]);
  
  return result.rows;
});

router.get('/', authenticateRequest, async (req, res) => {
  try {
    const userId = req.user.userId;
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;
    const unreadOnly = req.query.unread === 'true';
    
    let notifications;
    
    if (unreadOnly) {
      const result = await pgPool.query(`
        SELECT n.id, n.type, n.title, n.message, n.data, n.read, n.created_at,
               u.username, u.first_name, u.last_name, u.profile_image_url
        FROM notifications n
        LEFT JOIN users u ON n.actor_id = u.id
        WHERE n.user_id = $1 AND n.read = false
        ORDER BY n.created_at DESC
        LIMIT $2 OFFSET $3
      `, [userId, limit, offset]);
      
      notifications = result.rows;
    } else {
      notifications = await getUserNotifications(userId, limit, offset);
    }
    
    res.json({ 
      notifications,
      pagination: { limit, offset }
    });
    
  } catch (error) {
    logger.error('Get notifications failed:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

// Mark notification as read
router.put('/:id/read', authenticateRequest, async (req, res) => {
  try {
    const notificationId = req.params.id;
    const userId = req.user.userId;
    
    const result = await pgPool.query(
      'UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2 RETURNING id',
      [notificationId, userId]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    
    res.json({ message: 'Notification marked as read' });
    
  } catch (error) {
    logger.error('Mark notification read failed:', error);
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
});

// Mark all notifications as read
router.put('/read-all', authenticateRequest, async (req, res) => {
  try {
    const userId = req.user.userId;
    
    await pgPool.query(
      'UPDATE notifications SET read = true WHERE user_id = $1 AND read = false',
      [userId]
    );
    
    res.json({ message: 'All notifications marked as read' });
    
  } catch (error) {
    logger.error('Mark all notifications read failed:', error);
    res.status(500).json({ error: 'Failed to mark notifications as read' });
  }
});

// Create and send notification
export const createNotification = async (notification) => {
  try {
    const notificationId = uuidv4();
    
    await pgPool.query(`
      INSERT INTO notifications (
        id, user_id, actor_id, type, title, message, data, read, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, false, NOW())
    `, [
      notificationId,
      notification.userId,
      notification.actorId,
      notification.type,
      notification.title,
      notification.message,
      JSON.stringify(notification.data || {}),
    ]);
    
    // Send real-time notification via WebSocket
    io.to(`user:${notification.userId}`).emit('notification', {
      id: notificationId,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      timestamp: new Date().toISOString()
    });
    
    logger.info(`Notification sent to user ${notification.userId}: ${notification.type}`);
    
  } catch (error) {
    logger.error('Create notification failed:', error);
    throw error;
  }
};

export default router;