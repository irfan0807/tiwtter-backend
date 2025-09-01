import express from 'express';
import { UserActivity, TweetMetrics } from '../models/Analytics.js';
import { authenticateRequest, authorizeRoles } from '../../../shared/auth.js';
import { createCircuitBreaker } from '../../../shared/resilience.js';
import logger from '../../../shared/logger.js';

const router = express.Router();

// Track user activity
export const trackActivity = async (activityData) => {
  try {
    const activity = new UserActivity(activityData);
    await activity.save();
    logger.info(`Activity tracked: ${activityData.action} by user ${activityData.userId}`);
  } catch (error) {
    logger.error('Track activity failed:', error);
  }
};

// Get user analytics
const getUserAnalytics = createCircuitBreaker(async (userId, timeRange) => {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - timeRange);
  
  const activities = await UserActivity.aggregate([
    {
      $match: {
        userId,
        timestamp: { $gte: startDate }
      }
    },
    {
      $group: {
        _id: '$action',
        count: { $sum: 1 },
        lastActivity: { $max: '$timestamp' }
      }
    }
  ]);
  
  const tweetMetrics = await TweetMetrics.aggregate([
    {
      $match: {
        userId,
        createdAt: { $gte: startDate }
      }
    },
    {
      $group: {
        _id: null,
        totalImpressions: { $sum: '$impressions' },
        totalEngagements: { $sum: '$engagements' },
        totalLikes: { $sum: '$likes' },
        totalRetweets: { $sum: '$retweets' },
        totalReplies: { $sum: '$replies' },
        avgEngagementRate: { $avg: { $divide: ['$engagements', '$impressions'] } }
      }
    }
  ]);
  
  return {
    activities: activities.reduce((acc, item) => {
      acc[item._id] = item.count;
      return acc;
    }, {}),
    tweetMetrics: tweetMetrics[0] || {
      totalImpressions: 0,
      totalEngagements: 0,
      totalLikes: 0,
      totalRetweets: 0,
      totalReplies: 0,
      avgEngagementRate: 0
    }
  };
});

router.get('/user/:userId', 
  authenticateRequest,
  authorizeRoles(['admin', 'analyst']),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const timeRange = parseInt(req.query.days) || 30;
      
      const analytics = await getUserAnalytics(userId, timeRange);
      
      res.json({ analytics, timeRange });
      
    } catch (error) {
      logger.error('Get user analytics failed:', error);
      res.status(500).json({ error: 'Failed to fetch analytics' });
    }
  }
);

// Get platform-wide analytics
router.get('/platform', 
  authenticateRequest,
  authorizeRoles(['admin', 'analyst']),
  async (req, res) => {
    try {
      const timeRange = parseInt(req.query.days) || 7;
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - timeRange);
      
      const [userStats, tweetStats, engagementStats] = await Promise.all([
        // User statistics
        UserActivity.aggregate([
          {
            $match: {
              action: 'user.created',
              timestamp: { $gte: startDate }
            }
          },
          {
            $group: {
              _id: {
                date: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } }
              },
              newUsers: { $sum: 1 }
            }
          },
          { $sort: { '_id.date': 1 } }
        ]),
        
        // Tweet statistics
        UserActivity.aggregate([
          {
            $match: {
              action: 'tweet.created',
              timestamp: { $gte: startDate }
            }
          },
          {
            $group: {
              _id: {
                date: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } }
              },
              newTweets: { $sum: 1 }
            }
          },
          { $sort: { '_id.date': 1 } }
        ]),
        
        // Engagement statistics
        TweetMetrics.aggregate([
          {
            $match: {
              createdAt: { $gte: startDate }
            }
          },
          {
            $group: {
              _id: null,
              totalImpressions: { $sum: '$impressions' },
              totalEngagements: { $sum: '$engagements' },
              avgEngagementRate: { $avg: { $divide: ['$engagements', '$impressions'] } }
            }
          }
        ])
      ]);
      
      res.json({
        platform: {
          userGrowth: userStats,
          tweetVolume: tweetStats,
          engagement: engagementStats[0] || {
            totalImpressions: 0,
            totalEngagements: 0,
            avgEngagementRate: 0
          }
        },
        timeRange
      });
      
    } catch (error) {
      logger.error('Get platform analytics failed:', error);
      res.status(500).json({ error: 'Failed to fetch platform analytics' });
    }
  }
);

export default router;