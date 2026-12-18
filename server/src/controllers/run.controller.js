import Run from '../models/run.model.js';
import Workflow from '../models/workflow.model.js';
import { getDatabaseStatus } from '../config/db.js';
import { DEFAULT_TRIGGER_PAYLOAD, executeSavedWorkflow } from '../services/executionEngine.js';
import { reserveDemoResource } from '../services/demoLimits.js';

function fail(res, next, statusCode, message) {
  res.status(statusCode);
  next(new Error(message));
}

function ensureDatabase(res, next) {
  if (getDatabaseStatus() !== 'connected') {
    fail(res, next, 503, 'Database is unavailable');
    return false;
  }
  return true;
}

function isValidId(id) {
  return typeof id === 'string' && /^[a-f\d]{24}$/i.test(id);
}

function getAuthenticatedOwnerId(req, res, next) {
  const ownerId = req.user?.id;
  if (!isValidId(ownerId)) {
    fail(res, next, 401, 'Authentication required.');
    return null;
  }
  return ownerId;
}

function toRunSummaryResponse(doc) {
  return {
    id: doc._id.toString(),
    workflowId: doc.workflow.toString(),
    workflowName: doc.workflowName,
    status: doc.status,
    startedAt: doc.startedAt,
    finishedAt: doc.finishedAt || null,
    triggerInput: doc.triggerInput,
    nodeCount: Array.isArray(doc.nodes) ? doc.nodes.length : 0,
    error: doc.error || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function toRunDetailResponse(doc) {
  return {
    id: doc._id.toString(),
    workflowId: doc.workflow.toString(),
    workflowName: doc.workflowName,
    status: doc.status,
    startedAt: doc.startedAt,
    finishedAt: doc.finishedAt || null,
    triggerInput: doc.triggerInput,
    nodes: Array.isArray(doc.nodes)
      ? doc.nodes.map((node) => ({
          nodeId: node.nodeId,
          label: node.label,
          status: node.status,
          startedAt: node.startedAt || null,
          finishedAt: node.finishedAt || null,
          output: node.output !== undefined ? node.output : null,
          error: node.error || null,
        }))
      : [],
    error: doc.error || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function createWorkflowRun(req, res, next) {
  if (!ensureDatabase(res, next)) return;
  const ownerId = getAuthenticatedOwnerId(req, res, next);
  if (!ownerId) return;

  const { id } = req.params;
  if (!isValidId(id)) {
    return fail(res, next, 400, 'Invalid workflow ID');
  }

  try {
    const workflow = await Workflow.findOne({ _id: id, owner: ownerId });
    if (!workflow) {
      return fail(res, next, 404, 'Workflow not found');
    }
    if (workflow.deletedAt || workflow.archivedAt) {
      return fail(res, next, 410, 'Workflow has been deleted');
    }

    let triggerInput = DEFAULT_TRIGGER_PAYLOAD;
    if (req.body && req.body.triggerInput !== undefined) {
      if (
        req.body.triggerInput === null ||
        typeof req.body.triggerInput !== 'object' ||
        Array.isArray(req.body.triggerInput)
      ) {
        return fail(res, next, 400, 'triggerInput must be a valid JSON object');
      }
      triggerInput = req.body.triggerInput;
    }

    try {
      await reserveDemoResource('runs');
    } catch (quotaError) {
      if (Number.isInteger(quotaError.statusCode)) {
        return fail(res, next, quotaError.statusCode, quotaError.message);
      }
      throw quotaError;
    }

    const run = await executeSavedWorkflow(workflow, triggerInput);
    res.status(201).json({
      success: true,
      run: toRunDetailResponse(run),
    });
  } catch (err) {
    next(err);
  }
}

export async function getRun(req, res, next) {
  if (!ensureDatabase(res, next)) return;
  const ownerId = getAuthenticatedOwnerId(req, res, next);
  if (!ownerId) return;

  const { id } = req.params;
  if (!isValidId(id)) {
    return fail(res, next, 400, 'Invalid run ID');
  }

  try {
    const run = await Run.findOne({ _id: id, owner: ownerId });
    if (!run) {
      return fail(res, next, 404, 'Run not found');
    }

    res.json({
      success: true,
      run: toRunDetailResponse(run),
    });
  } catch (err) {
    next(err);
  }
}

export async function listRuns(req, res, next) {
  if (!ensureDatabase(res, next)) return;
  const ownerId = getAuthenticatedOwnerId(req, res, next);
  if (!ownerId) return;

  const { workflowId, limit: rawLimit } = req.query;
  const filter = { owner: ownerId };

  if (workflowId !== undefined) {
    if (!isValidId(workflowId)) {
      return fail(res, next, 400, 'Invalid workflowId query parameter');
    }
    filter.workflow = workflowId;
  }

  let limit = 20;
  if (rawLimit !== undefined) {
    const parsedLimit = Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit <= 0) {
      return fail(res, next, 400, 'limit must be a positive integer');
    }
    if (parsedLimit > 100) {
      return fail(res, next, 400, 'limit cannot exceed 100');
    }
    limit = parsedLimit;
  }

  try {
    const runs = await Run.find(filter)
      .sort({ startedAt: -1, createdAt: -1 })
      .limit(limit);

    res.json({
      success: true,
      runs: runs.map(toRunSummaryResponse),
      count: runs.length,
    });
  } catch (err) {
    next(err);
  }
}
