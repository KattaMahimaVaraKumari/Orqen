import mongoose from 'mongoose';
import { createDefaultWorkflowGraph } from '../services/workflowGraph.js';

const workflowNodeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    type: { type: String, enum: ['trigger', 'condition', 'action'], required: true },
    label: { type: String, required: true },
    position: {
      x: { type: Number, required: true },
      y: { type: Number, required: true },
    },
    config: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { _id: false }
);

const workflowEdgeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    source: { type: String, required: true },
    target: { type: String, required: true },
    sourceHandle: { type: String, enum: ['match', 'otherwise'] },
    label: { type: String },
  },
  { _id: false }
);

const workflowGraphSchema = new mongoose.Schema(
  {
    nodes: { type: [workflowNodeSchema], required: true },
    edges: { type: [workflowEdgeSchema], required: true },
  },
  { _id: false }
);

const workflowSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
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
    deletedAt: {
      type: Date,
      default: null,
    },
    // Keep legacy archived records hidden as deleted without a data migration.
    archivedAt: {
      type: Date,
      default: null,
    },
    graph: {
      type: workflowGraphSchema,
      default: createDefaultWorkflowGraph,
    },
  },
  { timestamps: true }
);

workflowSchema.index({ owner: 1, deletedAt: 1, archivedAt: 1, updatedAt: -1, _id: 1 });

export default mongoose.model('Workflow', workflowSchema);
