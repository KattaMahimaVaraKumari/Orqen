import mongoose from 'mongoose';

const rateLimitWindowSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, min: 1 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, collection: 'rate_limit_windows' }
);

rateLimitWindowSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('RateLimitWindow', rateLimitWindowSchema);
