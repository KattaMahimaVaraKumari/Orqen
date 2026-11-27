import mongoose from 'mongoose';

const nodeExecutionSchema = new mongoose.Schema(
  {
    nodeId: { type: String, required: true },
    label: { type: String, required: true },
    status: {
      type: String,
      enum: ['running', 'succeeded', 'failed', 'skipped'],
      required: true,
    },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    output: { type: mongoose.Schema.Types.Mixed },
    error: { type: String },
  },
  { _id: false }
);

const runSchema = new mongoose.Schema(
  {
    workflow: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workflow',
      required: true,
      index: true,
    },
    workflowName: {
      type: String,
      required: true,
      maxlength: 120,
    },
    status: {
      type: String,
      enum: ['running', 'succeeded', 'failed', 'interrupted'],
      required: true,
    },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date },
    triggerInput: { type: mongoose.Schema.Types.Mixed, required: true },
    nodes: { type: [nodeExecutionSchema], default: [] },
    error: { type: String },
  },
  { timestamps: true }
);

runSchema.index({ workflow: 1, startedAt: -1 });

export default mongoose.model('Run', runSchema);
