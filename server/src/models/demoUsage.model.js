import mongoose from 'mongoose';

const demoUsageSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    workflows: { type: Number, required: true, min: 0 },
    runs: { type: Number, required: true, min: 0 },
  },
  { versionKey: false, timestamps: true, collection: 'demo_usage' }
);

export default mongoose.model('DemoUsage', demoUsageSchema);
