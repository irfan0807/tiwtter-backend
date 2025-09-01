import { GraphQLDateTime, GraphQLJSON } from 'graphql-scalars';
import axios from 'axios';
import { createCircuitBreaker } from '../../shared/resilience.js';
import logger from '../../shared/logger.js';

// Service clients with circuit breakers
const userServiceClient = createCircuitBreaker(async (endpoint, options = {}) => {
  const response = await axios(`${process.env.USER_SERVICE_URL}${endpoint}`, options);
  return response.data;
});

const tweetServiceClient = createCircuitBreaker(async (endpoint, options = {}) => {
  const response = await axios(`${process.env.TWEET_SERVICE_URL}${endpoint}`, options);
  return response.data;
});

const timelineServiceClient = createCircuitBreaker(async (endpoint, options = {}) => {
  const response = await axios(`${process.env.TIMELINE_SERVICE_URL}${endpoint}`, options);
  return response.data;
});

const notificationServiceClient = createCircuitBreaker(async (endpoint, options = {}) => {
  const response = await axios(`${process.env.NOTIFICATION_SERVICE_URL}${endpoint}`, options);
  return response.data;
});

const requireAuth = (user) => {
  if (!user) {
    throw new Error('Authentication required');
  }
  return user;
};

export const resolvers = {
  DateTime: GraphQLDateTime,
  JSON: GraphQLJSON,
  
  Query: {
    me: async (_, __, { user }) => {
      requireAuth(user);
      const response = await userServiceClient('/api/profile/me', {
        headers: { Authorization: `Bearer ${generateToken(user)}` }
      });
      return response.user;
    },
    
    user: async (_, { id, username }) => {
      const endpoint = id ? `/api/users/${id}` : `/api/users/username/${username}`;
      const response = await userServiceClient(endpoint);
      return response.user;
    },
    
    searchUsers: async (_, { query, limit, offset }) => {
      const response = await userServiceClient(`/api/users/search/${query}?limit=${limit}&offset=${offset}`);
      return response.users;
    },
    
    tweet: async (_, { id }, { user }) => {
      const headers = user ? { Authorization: `Bearer ${generateToken(user)}` } : {};
      const response = await tweetServiceClient(`/api/tweets/${id}`, { headers });
      return response.tweet;
    },
    
    userTweets: async (_, { username, limit, offset }, { user }) => {
      const headers = user ? { Authorization: `Bearer ${generateToken(user)}` } : {};
      const response = await tweetServiceClient(`/api/tweets/user/${username}?limit=${limit}&offset=${offset}`, { headers });
      return response.tweets;
    },
    
    homeTimeline: async (_, { limit, cursor }, { user }) => {
      requireAuth(user);
      const offset = cursor ? parseInt(Buffer.from(cursor, 'base64').toString()) : 0;
      const response = await timelineServiceClient(`/api/timeline/home?limit=${limit}&offset=${offset}`, {
        headers: { Authorization: `Bearer ${generateToken(user)}` }
      });
      
      return {
        tweets: response.timeline,
        hasNextPage: response.timeline.length === limit,
        nextCursor: response.timeline.length === limit 
          ? Buffer.from((offset + limit).toString()).toString('base64')
          : null
      };
    },
    
    publicTimeline: async (_, { limit, cursor }) => {
      const offset = cursor ? parseInt(Buffer.from(cursor, 'base64').toString()) : 0;
      const response = await timelineServiceClient(`/api/timeline/public?limit=${limit}&offset=${offset}`);
      
      return {
        tweets: response.timeline,
        hasNextPage: response.timeline.length === limit,
        nextCursor: response.timeline.length === limit 
          ? Buffer.from((offset + limit).toString()).toString('base64')
          : null
      };
    },
    
    notifications: async (_, { limit, offset, unreadOnly }, { user }) => {
      requireAuth(user);
      const response = await notificationServiceClient(`/api/notifications?limit=${limit}&offset=${offset}&unread=${unreadOnly}`, {
        headers: { Authorization: `Bearer ${generateToken(user)}` }
      });
      return response.notifications;
    }
  },
  
  Mutation: {
    register: async (_, { email, username, password, firstName, lastName }) => {
      const response = await userServiceClient('/api/auth/register', {
        method: 'POST',
        data: { email, username, password, firstName, lastName }
      });
      return response;
    },
    
    login: async (_, { email, password }) => {
      const response = await userServiceClient('/api/auth/login', {
        method: 'POST',
        data: { email, password }
      });
      return response;
    },
    
    createTweet: async (_, { input }, { user }) => {
      requireAuth(user);
      const response = await tweetServiceClient('/api/tweets', {
        method: 'POST',
        headers: { Authorization: `Bearer ${generateToken(user)}` },
        data: input
      });
      return response.tweet;
    },
    
    likeTweet: async (_, { tweetId }, { user }) => {
      requireAuth(user);
      await tweetServiceClient(`/api/engagement/like/${tweetId}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${generateToken(user)}` }
      });
      return true;
    },
    
    followUser: async (_, { userId }, { user }) => {
      requireAuth(user);
      await userServiceClient(`/api/users/${userId}/follow`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${generateToken(user)}` }
      });
      return true;
    }
  },
  
  // Field resolvers
  Tweet: {
    author: async (tweet) => {
      const response = await userServiceClient(`/api/users/${tweet.user_id || tweet.author_id}`);
      return response.user;
    },
    
    replyTo: async (tweet) => {
      if (!tweet.reply_to_id) return null;
      const response = await tweetServiceClient(`/api/tweets/${tweet.reply_to_id}`);
      return response.tweet;
    }
  }
};