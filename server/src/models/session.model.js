import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    // Stores the SHA-256 hex digest of the opaque session cookie token.
    _id: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    versionKey: false,
    timestamps: true,
    collection: 'sessions',
  }
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model('Session', sessionSchema);
