import { connectRabbitMQ } from '../../../shared/messageQueue.js';
import { createNotification } from '../routes/notificationRoutes.js';
import logger from '../../../shared/logger.js';

const startNotificationConsumer = async () => {
  try {
    const channel = await connectRabbitMQ();
    
    // Declare queues for different notification types
    await channel.assertQueue('notifications.likes', { durable: true });
    await channel.assertQueue('notifications.follows', { durable: true });
    await channel.assertQueue('notifications.retweets', { durable: true });
    
    // Bind queues to exchanges
    await channel.bindQueue('notifications.likes', 'tweet.events', 'tweet.liked');
    await channel.bindQueue('notifications.follows', 'user.events', 'user.followed');
    await channel.bindQueue('notifications.retweets', 'tweet.events', 'tweet.retweeted');
    
    // Process like notifications
    await channel.consume('notifications.likes', async (msg) => {
      try {
        const event = JSON.parse(msg.content.toString());
        
        // Get tweet owner
        const result = await pgPool.query('SELECT user_id FROM tweets WHERE id = $1', [event.tweetId]);
        if (result.rows.length === 0) return;
        
        const tweetOwnerId = result.rows[0].user_id;
        
        // Don't notify if user liked their own tweet
        if (tweetOwnerId === event.userId) return;
        
        await createNotification({
          userId: tweetOwnerId,
          actorId: event.userId,
          type: 'like',
          title: 'New Like',
          message: 'Someone liked your tweet',
          data: { tweetId: event.tweetId }
        });
        
        channel.ack(msg);
      } catch (error) {
        logger.error('Process like notification failed:', error);
        channel.nack(msg, false, true);
      }
    });
    
    // Process follow notifications
    await channel.consume('notifications.follows', async (msg) => {
      try {
        const event = JSON.parse(msg.content.toString());
        
        await createNotification({
          userId: event.followeeId,
          actorId: event.followerId,
          type: 'follow',
          title: 'New Follower',
          message: 'Someone started following you',
          data: { followerId: event.followerId }
        });
        
        channel.ack(msg);
      } catch (error) {
        logger.error('Process follow notification failed:', error);
        channel.nack(msg, false, true);
      }
    });
    
    // Process retweet notifications
    await channel.consume('notifications.retweets', async (msg) => {
      try {
        const event = JSON.parse(msg.content.toString());
        
        await createNotification({
          userId: event.originalAuthorId,
          actorId: event.userId,
          type: 'retweet',
          title: 'Retweet',
          message: 'Someone retweeted your tweet',
          data: { tweetId: event.tweetId }
        });
        
        channel.ack(msg);
      } catch (error) {
        logger.error('Process retweet notification failed:', error);
        channel.nack(msg, false, true);
      }
    });
    
    logger.info('Notification consumer started successfully');
    
  } catch (error) {
    logger.error('Notification consumer failed to start:', error);
  }
};

startNotificationConsumer();