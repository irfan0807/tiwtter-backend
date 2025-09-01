import mongoose from 'mongoose';

const userActivitySchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  action: { type: String, required: true, index: true },
  resourceType: { type: String, required: true },
  resourceId: { type: String, required: true },
  metadata: { type: mongoose.Schema.Types.Mixed },
  timestamp: { type: Date, default: Date.now, index: true },
  sessionId: { type: String, index: true },
  userAgent: String,
  ipAddress: String
});

const tweetMetricsSchema = new mongoose.Schema({
  tweetId: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, index: true },
  impressions: { type: Number, default: 0 },
  engagements: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  likes: { type: Number, default: 0 },
  retweets: { type: Number, default: 0 },
  replies: { type: Number, default: 0 },
  shares: { type: Number, default: 0 },
  reach: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: true },
  updatedAt: { type: Date, default: Date.now }
});

const systemMetricsSchema = new mongoose.Schema({
  metricType: { type: String, required: true, index: true },
  value: { type: Number, required: true },
  tags: { type: Map, of: String },
  timestamp: { type: Date, default: Date.now, index: true }
});

// Add indexes for performance
userActivitySchema.index({ userId: 1, timestamp: -1 });
userActivitySchema.index({ action: 1, timestamp: -1 });
tweetMetricsSchema.index({ userId: 1, createdAt: -1 });
systemMetricsSchema.index({ metricType: 1, timestamp: -1 });

export const UserActivity = mongoose.model('UserActivity', userActivitySchema);
export const TweetMetrics = mongoose.model('TweetMetrics', tweetMetricsSchema);
export const SystemMetrics = mongoose.model('SystemMetrics', systemMetricsSchema);