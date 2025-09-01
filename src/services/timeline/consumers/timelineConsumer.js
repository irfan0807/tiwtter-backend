import { kafkaConsumer } from '../../../shared/messageQueue.js';
import { invalidateTimelineCache } from '../routes/timelineRoutes.js';
import { redis } from '../../../shared/database.js';
import logger from '../../../shared/logger.js';

const startTimelineConsumer = async () => {
  try {
    await kafkaConsumer.subscribe({ topics: ['tweet.events', 'user.events'] });
    
    await kafkaConsumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        const event = JSON.parse(message.value.toString());
        
        logger.info(`Processing timeline event: ${topic}`, event);
        
        switch (event.type) {
          case 'tweet.created':
            await handleTweetCreated(event);
            break;
          case 'tweet.deleted':
            await handleTweetDeleted(event);
            break;
          case 'user.followed':
            await handleUserFollowed(event);
            break;
          default:
            logger.warn(`Unknown event type: ${event.type}`);
        }
      },
    });
    
  } catch (error) {
    logger.error('Timeline consumer error:', error);
  }
};

const handleTweetCreated = async (event) => {
  try {
    // Invalidate cache for tweet author and their followers
    await invalidateTimelineCache(event.userId);
    
    // Get followers and invalidate their cache too
    const result = await pgPool.query(
      'SELECT follower_id FROM follows WHERE followee_id = $1',
      [event.userId]
    );
    
    const followerIds = result.rows.map(row => row.follower_id);
    
    for (const followerId of followerIds) {
      await invalidateTimelineCache(followerId);
    }
    
    logger.info(`Timeline cache invalidated for tweet creation: ${event.tweetId}`);
  } catch (error) {
    logger.error('Handle tweet created failed:', error);
  }
};

const handleTweetDeleted = async (event) => {
  try {
    // Remove from all timeline caches
    const pattern = `timeline:*`;
    const keys = await redis.keys(pattern);
    
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    
    logger.info(`Timeline cache cleared for tweet deletion: ${event.tweetId}`);
  } catch (error) {
    logger.error('Handle tweet deleted failed:', error);
  }
};

const handleUserFollowed = async (event) => {
  try {
    // Invalidate follower's home timeline
    await invalidateTimelineCache(event.followerId);
    
    logger.info(`Timeline cache invalidated for new follow: ${event.followerId} -> ${event.followeeId}`);
  } catch (error) {
    logger.error('Handle user followed failed:', error);
  }
};

// Start the consumer
startTimelineConsumer();