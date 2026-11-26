import mongoose from 'mongoose';

const workflowSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      default: '',
      maxlength: 500,
    },
    intentText: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    trigger: {
      type: String,
      default: 'Manual',
      maxlength: 200,
    },
    status: {
      type: String,
      enum: ['Active', 'Draft', 'Paused'],
      default: 'Draft',
    },
    steps: {
      type: Number,
      default: 4,
      min: 0,
    },
    executions: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastRun: {
      type: String,
      default: 'Never',
      maxlength: 80,
    },
    lastRunState: {
      type: String,
      enum: ['success', 'failed'],
      default: 'success',
    },
  },
  { timestamps: true }
);

export default mongoose.model('Workflow', workflowSchema);
