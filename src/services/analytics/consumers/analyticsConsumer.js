import { kafkaConsumer } from '../../../shared/messageQueue.js';
import { UserActivity, TweetMetrics } from '../models/Analytics.js';
import logger from '../../../shared/logger.js';

const startAnalyticsConsumer = async () => {
  try {
    await kafkaConsumer.subscribe({ 
      topics: ['user.events', 'tweet.events', 'engagement.events'] 
    });
    
    await kafkaConsumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        const event = JSON.parse(message.value.toString());
        
        logger.info(`Processing analytics event: ${topic}`, event);
        
        try {
          // Track all events as user activities
          await UserActivity.create({
            userId: event.userId,
            action: event.type || topic,
            resourceType: getResourceType(topic),
            resourceId: getResourceId(event),
            metadata: event,
            timestamp: new Date(event.timestamp)
          });
          
          // Update tweet metrics for engagement events
          if (topic === 'engagement.events') {
            await updateTweetMetrics(event);
          }
          
        } catch (error) {
          logger.error('Process analytics event failed:', error);
        }
      },
    });
    
    logger.info('Analytics consumer started successfully');
    
  } catch (error) {
    logger.error('Analytics consumer failed to start:', error);
  }
};

const getResourceType = (topic) => {
  if (topic.includes('user')) return 'user';
  if (topic.includes('tweet')) return 'tweet';
  if (topic.includes('engagement')) return 'engagement';
  return 'unknown';
};

const getResourceId = (event) => {
  return event.tweetId || event.userId || event.id || 'unknown';
};

const updateTweetMetrics = async (event) => {
  try {
    const update = {};
    
    switch (event.type) {
      case 'tweet.liked':
        update.$inc = { likes: 1, engagements: 1 };
        break;
      case 'tweet.retweeted':
        update.$inc = { retweets: 1, engagements: 1 };
        break;
      case 'tweet.replied':
        update.$inc = { replies: 1, engagements: 1 };
        break;
      case 'tweet.viewed':
        update.$inc = { impressions: 1 };
        break;
      default:
        return;
    }
    
    update.$set = { updatedAt: new Date() };
    
    await TweetMetrics.findOneAndUpdate(
      { tweetId: event.tweetId },
      update,
      { upsert: true }
    );
    
  } catch (error) {
    logger.error('Update tweet metrics failed:', error);
  }
};

startAnalyticsConsumer();