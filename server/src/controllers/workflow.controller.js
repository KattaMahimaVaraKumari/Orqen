import mongoose from 'mongoose';
import Workflow from '../models/workflow.model.js';
import Run from '../models/run.model.js';
import { getDatabaseStatus } from '../config/db.js';
import {
  createDefaultWorkflowGraph,
  GraphValidationError,
  validateWorkflowGraph,
} from '../services/workflowGraph.js';
import { reserveDemoResource } from '../services/demoLimits.js';
import { isDemoMode } from '../config/demoMode.js';

const STATUSES = ['Active', 'Draft', 'Paused'];
const RUN_STATES = ['success', 'failed'];
export const EMPTY_RUN_SUMMARY = Object.freeze({
  executions: 0,
  latestRunAt: null,
  lastRunState: null,
});

export function toWorkflowResponse(doc, runSummary) {
  return {
    id: doc._id.toString(),
    name: doc.name,
    description: doc.description || '',
    intentText: doc.intentText || '',
    trigger: doc.trigger || 'Manual',
    status: doc.status,
    steps: Array.isArray(doc.graph?.nodes) ? doc.graph.nodes.length : 0,
    executions: runSummary ? runSummary.executions : doc.executions,
    lastRun: runSummary
      ? runSummary.latestRunAt?.toISOString() || 'Never'
      : doc.lastRun,
    lastRunState: runSummary ? runSummary.lastRunState : doc.lastRunState,
    deletedAt: doc.deletedAt || doc.archivedAt || null,
    isDeleted: Boolean(doc.deletedAt || doc.archivedAt),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function fail(res, next, statusCode, message) {
  res.status(statusCode);
  next(new Error(message));
}

function isValidId(id) {
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
}

function readString(value, field, { required = false, max = 500 } = {}) {
  if (value === undefined) {
    if (required) {
      return { error: `${field} is required` };
    }
    return { skip: true };
  }
  if (typeof value !== 'string') {
    return { error: `${field} must be a string` };
  }
  const trimmed = value.trim();
  if (required && !trimmed) {
    return { error: `${field} is required` };
  }
  if (trimmed.length > max) {
    return { error: `${field} must be ${max} characters or fewer` };
  }
  return { value: trimmed };
}

function readCount(value, field) {
  if (value === undefined) {
    return { skip: true };
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return { error: `${field} must be a number of 0 or more` };
  }
  return { value };
}

function pickWorkflowFields(body, { requireName = false } = {}) {
  const updates = {};
  const checks = [
    ['name', readString(body.name, 'name', { required: requireName || body.name !== undefined, max: 120 })],
    ['description', readString(body.description, 'description', { max: 500 })],
    ['intentText', readString(body.intentText, 'intentText', { max: 1000 })],
    ['trigger', readString(body.trigger, 'trigger', { max: 200 })],
    ['lastRun', readString(body.lastRun, 'lastRun', { max: 80 })],
    ['steps', readCount(body.steps, 'steps')],
    ['executions', readCount(body.executions, 'executions')],
  ];

  for (const [field, result] of checks) {
    if (result.error) {
      return { error: result.error };
    }
    if (!result.skip) {
      updates[field] = result.value;
    }
  }

  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) {
      return { error: 'status must be Active, Draft, or Paused' };
    }
    updates.status = body.status;
  }

  if (body.lastRunState !== undefined) {
    if (!RUN_STATES.includes(body.lastRunState)) {
      return { error: 'lastRunState must be success or failed' };
    }
    updates.lastRunState = body.lastRunState;
  }

  return { updates };
}

export function createWorkflowHandlers({
  WorkflowModel = Workflow,
  RunModel = Run,
  readDatabaseStatus = getDatabaseStatus,
  reserveDemo = reserveDemoResource,
  readDemoMode = isDemoMode,
} = {}) {
  function ensureDatabase(res, next) {
    if (readDatabaseStatus() !== 'connected') {
      fail(res, next, 503, 'Database is unavailable');
      return false;
    }
    return true;
  }

  function getAuthenticatedOwnerId(req, res, next) {
    const ownerId = req.user?.id;
    if (!isValidId(ownerId)) {
      fail(res, next, 401, 'Authentication required.');
      return null;
    }
    return ownerId;
  }

  async function failIfWorkflowUnavailable(res, next, id, ownerId) {
    const workflow = await WorkflowModel.findOne({ _id: id, owner: ownerId }).select('deletedAt archivedAt');
    if (!workflow) {
      fail(res, next, 404, 'Workflow not found');
      return true;
    }
    if (workflow.deletedAt || workflow.archivedAt) {
      fail(res, next, 410, 'Workflow has been deleted');
      return true;
    }
    return false;
  }

  async function getWorkflowRunSummary(ownerId, workflowId) {
    const ownerObjectId = ownerId instanceof mongoose.Types.ObjectId
      ? ownerId
      : new mongoose.Types.ObjectId(ownerId);
    const workflowObjectId = workflowId instanceof mongoose.Types.ObjectId
      ? workflowId
      : new mongoose.Types.ObjectId(workflowId);

    const [summary] = await RunModel.aggregate([
      { $match: { owner: ownerObjectId, workflow: workflowObjectId } },
      { $sort: { startedAt: -1, createdAt: -1 } },
      {
        $group: {
          _id: '$workflow',
          executions: { $sum: 1 },
          lastRunState: { $first: '$status' },
          latestRunAt: { $first: '$startedAt' },
        },
      },
    ]);

    return summary || EMPTY_RUN_SUMMARY;
  }

  async function listWorkflows(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      const ownerObjectId = new mongoose.Types.ObjectId(ownerId);

      const workflows = await WorkflowModel.find({
        owner: ownerObjectId,
        deletedAt: null,
        archivedAt: null,
      }).sort({ updatedAt: -1, _id: 1 });
      const [runAggregation] = await RunModel.aggregate([
        { $match: { owner: ownerObjectId } },
        {
          $facet: {
            workflowSummaries: [
              { $match: { workflow: { $in: workflows.map((workflow) => workflow._id) } } },
              { $sort: { startedAt: -1, createdAt: -1 } },
              {
                $group: {
                  _id: '$workflow',
                  executions: { $sum: 1 },
                  lastRunState: { $first: '$status' },
                  latestRunAt: { $first: '$startedAt' },
                },
              },
            ],
            totalRuns: [{ $count: 'count' }],
            statusCounts: [
              { $group: { _id: '$status', count: { $sum: 1 } } },
            ],
            averageDuration: [
              {
                $match: {
                  status: { $in: ['succeeded', 'failed'] },
                  $expr: {
                    $and: [
                      { $eq: [{ $type: '$startedAt' }, 'date'] },
                      { $eq: [{ $type: '$finishedAt' }, 'date'] },
                      { $gte: ['$finishedAt', '$startedAt'] },
                    ],
                  },
                },
              },
              {
                $group: {
                  _id: null,
                  milliseconds: {
                    $avg: { $subtract: ['$finishedAt', '$startedAt'] },
                  },
                },
              },
            ],
            recentRuns: [
              { $sort: { startedAt: -1, createdAt: -1, _id: -1 } },
              { $limit: 5 },
              {
                $project: {
                  _id: 0,
                  id: { $toString: '$_id' },
                  workflowId: { $toString: '$workflow' },
                  workflowName: 1,
                  status: 1,
                  startedAt: 1,
                  finishedAt: { $ifNull: ['$finishedAt', null] },
                  error: { $ifNull: ['$error', null] },
                  nodeCount: {
                    $cond: [
                      { $isArray: '$nodes' },
                      { $size: '$nodes' },
                      0,
                    ],
                  },
                },
              },
            ],
          },
        },
      ]);
      const summariesByWorkflowId = new Map(
        runAggregation.workflowSummaries.map((summary) => [summary._id.toString(), summary])
      );
      const runStatusCounts = {
        succeeded: 0,
        failed: 0,
        interrupted: 0,
        running: 0,
      };
      for (const { _id: status, count } of runAggregation.statusCounts) {
        if (Object.hasOwn(runStatusCounts, status)) {
          runStatusCounts[status] = count;
        }
      }

      res.status(200).json({
        success: true,
        demoMode: readDemoMode(),
        workflows: workflows.map((workflow) => (
          toWorkflowResponse(
            workflow,
            summariesByWorkflowId.get(workflow._id.toString()) || EMPTY_RUN_SUMMARY
          )
        )),
        dashboard: {
          activeWorkflowCount: workflows.length,
          totalRuns: runAggregation.totalRuns[0]?.count || 0,
          runCounts: runStatusCounts,
          averageDurationMs: runAggregation.averageDuration[0]?.milliseconds ?? null,
          recentRuns: runAggregation.recentRuns,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async function getWorkflow(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      if (!isValidId(req.params.id)) {
        return fail(res, next, 400, 'Invalid workflow id');
      }
      const workflow = await WorkflowModel.findOne({ _id: req.params.id, owner: ownerId });
      if (!workflow) {
        return fail(res, next, 404, 'Workflow not found');
      }
      const runSummary = await getWorkflowRunSummary(ownerId, workflow._id);
      res.status(200).json({ success: true, workflow: toWorkflowResponse(workflow, runSummary) });
    } catch (err) {
      next(err);
    }
  }

  async function getWorkflowGraph(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      if (!isValidId(req.params.id)) {
        return fail(res, next, 400, 'Invalid workflow id');
      }
      const workflow = await WorkflowModel.findOne({
        _id: req.params.id,
        owner: ownerId,
      }).select('graph deletedAt archivedAt');
      if (!workflow) {
        return fail(res, next, 404, 'Workflow not found');
      }
      if (workflow.deletedAt || workflow.archivedAt) {
        return fail(res, next, 410, 'Workflow has been deleted');
      }
      res.status(200).json({
        success: true,
        graph: workflow.graph || createDefaultWorkflowGraph(),
      });
    } catch (err) {
      next(err);
    }
  }

  async function saveWorkflowGraph(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      if (!isValidId(req.params.id)) {
        return fail(res, next, 400, 'Invalid workflow id');
      }

      let graph;
      try {
        graph = validateWorkflowGraph(req.body, { validateReferences: true });
      } catch (err) {
        if (err instanceof GraphValidationError) {
          return fail(res, next, 400, err.message);
        }
        throw err;
      }

      const steps = graph.nodes.length;
      const workflow = await WorkflowModel.findOneAndUpdate(
        { _id: req.params.id, owner: ownerId, deletedAt: null, archivedAt: null },
        { $set: { graph, steps } },
        { new: true, runValidators: true }
      ).select('_id graph steps updatedAt');
      if (!workflow) {
        return failIfWorkflowUnavailable(res, next, req.params.id, ownerId);
      }
      res.status(200).json({
        success: true,
        graph: workflow.graph,
        steps: workflow.steps ?? steps,
        updatedAt: workflow.updatedAt || null,
      });
    } catch (err) {
      next(err);
    }
  }

  async function createWorkflow(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      const body = req.body || {};
      const { error, updates } = pickWorkflowFields(body, { requireName: true });
      if (error) {
        return fail(res, next, 400, error);
      }
      updates.owner = ownerId;

      if (body.graph !== undefined) {
        try {
          updates.graph = validateWorkflowGraph(body.graph, { validateReferences: true });
        } catch (err) {
          if (err instanceof GraphValidationError) {
            return fail(res, next, 400, err.message);
          }
          throw err;
        }
        updates.steps = updates.graph.nodes.length;
      } else if (updates.steps === undefined) {
        updates.steps = createDefaultWorkflowGraph().nodes.length;
      }

      try {
        await reserveDemo('workflows');
      } catch (quotaError) {
        if (Number.isInteger(quotaError.statusCode)) {
          return fail(res, next, quotaError.statusCode, quotaError.message);
        }
        throw quotaError;
      }

      const workflow = await WorkflowModel.create(updates);
      const hasLegacySummaryOverride = body.executions !== undefined
        || body.lastRun !== undefined
        || body.lastRunState !== undefined;
      res.status(201).json({
        success: true,
        workflow: hasLegacySummaryOverride
          ? toWorkflowResponse(workflow)
          : toWorkflowResponse(workflow, EMPTY_RUN_SUMMARY),
      });
    } catch (err) {
      next(err);
    }
  }

  async function updateWorkflow(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      if (!isValidId(req.params.id)) {
        return fail(res, next, 400, 'Invalid workflow id');
      }
      const { error, updates } = pickWorkflowFields(req.body || {});
      if (error) {
        return fail(res, next, 400, error);
      }
      if (Object.keys(updates).length === 0) {
        return fail(res, next, 400, 'No workflow fields to update');
      }
      const workflow = await WorkflowModel.findOneAndUpdate(
        { _id: req.params.id, owner: ownerId, deletedAt: null, archivedAt: null },
        updates,
        {
          new: true,
          runValidators: true,
        }
      );
      if (!workflow) {
        return failIfWorkflowUnavailable(res, next, req.params.id, ownerId);
      }
      const runSummary = await getWorkflowRunSummary(ownerId, workflow._id);
      res.status(200).json({ success: true, workflow: toWorkflowResponse(workflow, runSummary) });
    } catch (err) {
      next(err);
    }
  }

  async function deleteWorkflow(req, res, next) {
    try {
      if (!ensureDatabase(res, next)) return;
      const ownerId = getAuthenticatedOwnerId(req, res, next);
      if (!ownerId) return;
      if (!isValidId(req.params.id)) {
        return fail(res, next, 400, 'Invalid workflow id');
      }
      const workflow = await WorkflowModel.findOneAndUpdate(
        { _id: req.params.id, owner: ownerId, deletedAt: null, archivedAt: null },
        { $set: { deletedAt: new Date() } },
        { new: true }
      );
      if (!workflow) {
        return failIfWorkflowUnavailable(res, next, req.params.id, ownerId);
      }
      res.status(200).json({
        success: true,
        message: 'Workflow deleted',
        workflow: toWorkflowResponse(workflow),
      });
    } catch (err) {
      next(err);
    }
  }

  return {
    listWorkflows,
    getWorkflow,
    getWorkflowGraph,
    saveWorkflowGraph,
    createWorkflow,
    updateWorkflow,
    deleteWorkflow,
  };
}

export const {
  listWorkflows,
  getWorkflow,
  getWorkflowGraph,
  saveWorkflowGraph,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
} = createWorkflowHandlers();
