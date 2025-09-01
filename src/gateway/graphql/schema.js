import { gql } from 'apollo-server-express';

export const typeDefs = gql`
  scalar DateTime
  scalar JSON

  type User {
    id: ID!
    email: String!
    username: String!
    firstName: String!
    lastName: String!
    bio: String
    location: String
    website: String
    profileImageUrl: String
    coverImageUrl: String
    followersCount: Int!
    followingCount: Int!
    tweetsCount: Int!
    verified: Boolean!
    createdAt: DateTime!
    lastLogin: DateTime
  }

  type Tweet {
    id: ID!
    content: String!
    author: User!
    replyToId: ID
    replyTo: Tweet
    visibility: TweetVisibility!
    likesCount: Int!
    retweetsCount: Int!
    repliesCount: Int!
    isLiked: Boolean!
    isRetweeted: Boolean!
    media: [Media!]!
    createdAt: DateTime!
  }

  type Media {
    id: ID!
    originalName: String!
    fileUrl: String!
    thumbnailUrl: String
    mimeType: String!
    fileSize: Int!
    width: Int
    height: Int
    duration: Int
  }

  type Notification {
    id: ID!
    type: NotificationType!
    title: String!
    message: String!
    read: Boolean!
    actor: User
    data: JSON
    createdAt: DateTime!
  }

  type Timeline {
    tweets: [Tweet!]!
    hasNextPage: Boolean!
    nextCursor: String
  }

  enum TweetVisibility {
    PUBLIC
    FOLLOWERS
    PRIVATE
  }

  enum NotificationType {
    LIKE
    RETWEET
    FOLLOW
    REPLY
    MENTION
  }

  input CreateTweetInput {
    content: String!
    mediaIds: [ID!]
    replyToId: ID
    visibility: TweetVisibility = PUBLIC
  }

  input UpdateProfileInput {
    firstName: String
    lastName: String
    bio: String
    location: String
    website: String
  }

  type AuthPayload {
    user: User!
    token: String!
  }

  type Query {
    # User queries
    me: User
    user(id: ID, username: String): User
    searchUsers(query: String!, limit: Int = 20, offset: Int = 0): [User!]!
    
    # Tweet queries
    tweet(id: ID!): Tweet
    userTweets(username: String!, limit: Int = 20, offset: Int = 0): [Tweet!]!
    
    # Timeline queries
    homeTimeline(limit: Int = 20, cursor: String): Timeline!
    publicTimeline(limit: Int = 20, cursor: String): Timeline!
    
    # Notification queries
    notifications(limit: Int = 20, offset: Int = 0, unreadOnly: Boolean = false): [Notification!]!
    unreadNotificationCount: Int!
  }

  type Mutation {
    # Authentication
    register(email: String!, username: String!, password: String!, firstName: String!, lastName: String!): AuthPayload!
    login(email: String!, password: String!): AuthPayload!
    
    # Profile management
    updateProfile(input: UpdateProfileInput!): User!
    followUser(userId: ID!): Boolean!
    unfollowUser(userId: ID!): Boolean!
    
    # Tweet management
    createTweet(input: CreateTweetInput!): Tweet!
    deleteTweet(id: ID!): Boolean!
    
    # Engagement
    likeTweet(tweetId: ID!): Boolean!
    unlikeTweet(tweetId: ID!): Boolean!
    retweetTweet(tweetId: ID!): Boolean!
    unretweetTweet(tweetId: ID!): Boolean!
    
    # Notifications
    markNotificationRead(id: ID!): Boolean!
    markAllNotificationsRead: Boolean!
  }

  type Subscription {
    notificationAdded(userId: ID!): Notification!
    tweetAdded: Tweet!
  }
`;