# Twitter Backend System API Documentation

## Overview

This comprehensive API documentation covers all endpoints for the Twitter-like social media platform backend system.

## Base URL
- **Production**: `https://api.twitter-backend.com`
- **Development**: `http://localhost:3000`

## Authentication

All protected endpoints require a JWT token in the Authorization header:
```
Authorization: Bearer <jwt_token>
```

## Rate Limiting

- **Global Limit**: 1000 requests per minute per IP
- **Authentication**: 5 attempts per 15 minutes per IP
- **Tweets**: 50 requests per minute per user
- **Likes**: 60 per minute per user
- **Retweets**: 30 per minute per user
- **Media Upload**: 10 uploads per 5 minutes per user

## REST API Endpoints

### Authentication & Users

#### POST /api/auth/register
Register a new user account.

**Request Body:**
```json
{
  "email": "user@example.com",
  "username": "johndoe",
  "password": "securepassword123",
  "firstName": "John",
  "lastName": "Doe"
}
```

**Response:**
```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "username": "johndoe",
    "firstName": "John",
    "lastName": "Doe",
    "role": "user",
    "createdAt": "2025-01-27T..."
  },
  "token": "jwt_token_here"
}
```

#### POST /api/auth/login
Authenticate user and get access token.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword123"
}
```

#### GET /api/users/:id
Get user profile by ID.

#### GET /api/users/search/:query
Search for users by username or name.

**Query Parameters:**
- `limit` (optional): Number of results (max 100, default 20)
- `offset` (optional): Pagination offset (default 0)

#### GET /api/profile/me 🔒
Get current user's profile (requires authentication).

#### PUT /api/profile/me 🔒
Update current user's profile.

#### POST /api/users/:id/follow 🔒
Follow a user.

#### DELETE /api/users/:id/follow 🔒
Unfollow a user.

### Tweets

#### POST /api/tweets 🔒
Create a new tweet.

**Request Body:**
```json
{
  "content": "This is my tweet content",
  "mediaIds": ["uuid1", "uuid2"],
  "replyToId": "uuid",
  "visibility": "public"
}
```

#### GET /api/tweets/:id
Get tweet by ID.

#### GET /api/tweets/user/:username
Get tweets by a specific user.

#### DELETE /api/tweets/:id 🔒
Delete a tweet (author only).

### Engagement

#### POST /api/engagement/like/:tweetId 🔒
Like a tweet.

#### DELETE /api/engagement/like/:tweetId 🔒
Unlike a tweet.

#### POST /api/engagement/retweet/:tweetId 🔒
Retweet a tweet.

#### DELETE /api/engagement/retweet/:tweetId 🔒
Remove retweet.

### Timeline

#### GET /api/timeline/home 🔒
Get user's personalized timeline.

**Query Parameters:**
- `limit` (optional): Number of tweets (max 100, default 20)
- `offset` (optional): Pagination offset

#### GET /api/timeline/public
Get public timeline.

### Notifications

#### GET /api/notifications 🔒
Get user notifications.

**Query Parameters:**
- `limit` (optional): Number of notifications (default 20)
- `offset` (optional): Pagination offset
- `unread` (optional): Only unread notifications (true/false)

#### PUT /api/notifications/:id/read 🔒
Mark notification as read.

#### PUT /api/notifications/read-all 🔒
Mark all notifications as read.

### Media

#### POST /api/media/upload 🔒
Upload media files.

**Request:** Multipart form data with files.

**Supported formats:**
- Images: JPEG, PNG, GIF (max 10MB)
- Videos: MP4, WebM (max 10MB)
- Maximum 4 files per upload

#### GET /api/media/:id
Get media file metadata.

#### DELETE /api/media/:id 🔒
Delete media file (owner only).

### Analytics (Admin/Analyst only)

#### GET /api/analytics/user/:userId 🔒
Get user analytics data.

#### GET /api/analytics/platform 🔒
Get platform-wide analytics.

## GraphQL API

### Endpoint
`POST /graphql`

### Example Queries

**Get Current User:**
```graphql
query Me {
  me {
    id
    username
    firstName
    lastName
    followersCount
    followingCount
    tweetsCount
  }
}
```

**Get Home Timeline:**
```graphql
query HomeTimeline($limit: Int, $cursor: String) {
  homeTimeline(limit: $limit, cursor: $cursor) {
    tweets {
      id
      content
      author {
        username
        firstName
        lastName
        verified
      }
      likesCount
      retweetsCount
      isLiked
      isRetweeted
      createdAt
    }
    hasNextPage
    nextCursor
  }
}
```

**Create Tweet:**
```graphql
mutation CreateTweet($input: CreateTweetInput!) {
  createTweet(input: $input) {
    id
    content
    author {
      username
    }
    createdAt
  }
}
```

## WebSocket Events (Notifications)

Connect to: `ws://localhost:3004`

**Authentication:** Send token in connection handshake.

**Events:**
- `notification`: Real-time notifications
- `tweet_added`: New tweets in timeline
- `user_online`: User online status

## Error Responses

All APIs return errors in this format:
```json
{
  "error": "Error message",
  "code": "ERROR_CODE",
  "details": ["Additional error details"]
}
```

**Common HTTP Status Codes:**
- `400`: Bad Request (validation errors)
- `401`: Unauthorized (authentication required)
- `403`: Forbidden (insufficient permissions)
- `404`: Not Found
- `409`: Conflict (duplicate resource)
- `429`: Too Many Requests (rate limited)
- `500`: Internal Server Error

## Security Considerations

1. **Input Validation**: All inputs are validated using Joi schemas
2. **SQL Injection Prevention**: Parameterized queries used throughout
3. **XSS Protection**: Content sanitization and CSP headers
4. **CSRF Protection**: CSRF tokens for state-changing operations
5. **Rate Limiting**: Comprehensive rate limiting at multiple levels
6. **Data Privacy**: GDPR-compliant data handling

## Performance Features

1. **Caching**: Redis caching for frequently accessed data
2. **Database Optimization**: Proper indexing and query optimization
3. **CDN Integration**: Media files served via CDN
4. **Connection Pooling**: Efficient database connection management
5. **Horizontal Scaling**: Stateless services for easy scaling