import Run from '../models/run.model.js';
import mongoose from 'mongoose';
import {
  GraphValidationError,
  isValidConditionFieldPath,
  validateWorkflowGraph,
} from './workflowGraph.js';
import {
  ACTION_HANDLER_ORDER,
  LINEAR_HANDLER,
  MOCK_HANDLERS,
  SLACK_HANDLER,
} from './mockHandlers.js';
import { getAccessibleUpstreamNodes } from './workflowReferences.js';

const OPERATORS = new Set(['equals', 'notEquals']);

export const DEFAULT_TRIGGER_PAYLOAD = Object.freeze({
  deployment: Object.freeze({
    environment: 'production',
    state: 'failure',
    service: 'storefront',
  }),
});

export const ALTERNATE_TRIGGER_PAYLOAD = Object.freeze({
  deployment: Object.freeze({
    environment: 'production',
    state: 'success',
    service: 'storefront',
  }),
});

const INTERRUPTED_RUN_MESSAGE = 'Run was interrupted because the server stopped before it finished.';
const INTERRUPTED_NODE_MESSAGE = 'Node was interrupted because the server stopped before it finished.';
export const STALE_RUN_THRESHOLD_MS = 5 * 60 * 1000;
export const STALE_RUN_RECOVERY_INTERVAL_MS = 60 * 1000;
const activeRunIds = new Set();

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function readFieldPath(input, fieldPath) {
  if (!isValidConditionFieldPath(fieldPath)) {
    throw new Error('Condition field path is not allowed');
  }
  const parts = fieldPath.split('.');

  let current = input;
  for (const part of parts) {
    if (!isPlainObject(current) || !Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

const TEMPLATE_FIELD_PATH = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const BLOCKED_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

function isValidTemplatePath(fieldPath) {
  return typeof fieldPath === 'string'
    && TEMPLATE_FIELD_PATH.test(fieldPath)
    && !fieldPath.split('.').some((segment) => BLOCKED_SEGMENTS.has(segment));
}

export function readTemplatePath(input, fieldPath) {
  if (!isValidTemplatePath(fieldPath)) {
    return undefined;
  }
  const parts = fieldPath.split('.');

  let current = input;
  for (const part of parts) {
    if (!isPlainObject(current) || !Object.prototype.hasOwnProperty.call(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

const TEMPLATE_EXPRESSION = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

export function resolveTemplateString(template, context) {
  if (typeof template !== 'string' || !template.includes('{{')) {
    return template;
  }
  return template.replace(TEMPLATE_EXPRESSION, (_match, expression) => {
    try {
      const value = readTemplatePath(context, expression);
      return value !== undefined && value !== null ? String(value) : '';
    } catch {
      return '';
    }
  });
}

function resolveActionConfig(config, context) {
  const resolved = { ...config };
  if (typeof resolved.detail === 'string') {
    resolved.detail = resolveTemplateString(resolved.detail, context);
  }
  if (typeof resolved.title === 'string') {
    resolved.title = resolveTemplateString(resolved.title, context);
  }
  if (typeof resolved.channel === 'string') {
    resolved.channel = resolveTemplateString(resolved.channel, context);
  }
  return resolved;
}

function isComparable(value) {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

export function evaluateCondition(config, triggerInput) {
  if (!config || !OPERATORS.has(config.operator)) {
    throw new Error('Condition operator is not allowed');
  }
  const actual = readFieldPath(triggerInput, config.field);
  const comparable = actual === undefined || isComparable(actual);
  let matched = false;
  if (config.operator === 'equals') {
    matched = comparable && actual === config.value;
  } else if (comparable) {
    matched = actual !== config.value;
  } else {
    matched = true;
  }

  return {
    matched,
    field: config.field,
    operator: config.operator,
    expected: config.value,
    actual: isComparable(actual) ? actual : null,
  };
}

function cloneTriggerInput(triggerInput) {
  const source = triggerInput === undefined ? DEFAULT_TRIGGER_PAYLOAD : triggerInput;
  if (!isPlainObject(source)) {
    throw new Error('Trigger input must be a plain object');
  }
  return structuredClone(source);
}

function resolveHandlers(overrides) {
  if (overrides === undefined) return MOCK_HANDLERS;
  if (!isPlainObject(overrides)) {
    throw new Error('Action handlers must come from the local allowlist');
  }
  const resolved = { ...MOCK_HANDLERS };
  for (const [name, handler] of Object.entries(overrides)) {
    if (!Object.prototype.hasOwnProperty.call(MOCK_HANDLERS, name) || typeof handler !== 'function') {
      throw new Error('Action handlers must come from the local allowlist');
    }
    resolved[name] = handler;
  }
  return resolved;
}

function handlerRank(node) {
  const rank = ACTION_HANDLER_ORDER.indexOf(node.config.handler);
  return rank === -1 ? ACTION_HANDLER_ORDER.length : rank;
}

function orderEdges(edges, nodesById) {
  const others = [];
  const actions = [];
  for (const edge of edges) {
    const target = nodesById.get(edge.target);
    if (target?.type === 'action') actions.push(edge);
    else others.push(edge);
  }
  actions.sort((left, right) => {
    const byHandler = handlerRank(nodesById.get(left.target)) - handlerRank(nodesById.get(right.target));
    if (byHandler !== 0) return byHandler;
    return left.target.localeCompare(right.target);
  });
  return [...others, ...actions];
}

function errorMessage(err) {
  return err instanceof Error && err.message ? err.message : 'Execution failed';
}

function executeNode(node, context, handlers) {
  const startedAt = new Date();
  try {
    if (node.type === 'trigger') {
      return {
        nodeId: node.id,
        label: node.label,
        status: 'succeeded',
        startedAt,
        finishedAt: new Date(),
        output: { event: node.config.event, accepted: true },
      };
    }

    if (node.type === 'condition') {
      return {
        nodeId: node.id,
        label: node.label,
        status: 'succeeded',
        startedAt,
        finishedAt: new Date(),
        output: evaluateCondition(node.config, context.trigger),
      };
    }

    const handler = handlers[node.config.handler];
    if (typeof handler !== 'function' || (node.config.handler !== SLACK_HANDLER && node.config.handler !== LINEAR_HANDLER)) {
      throw new Error('Action handler is not allowed');
    }
    const resolvedConfig = resolveActionConfig(node.config, context);
    const output = handler(resolvedConfig, context.trigger);
    if (output && typeof output.then === 'function') {
      throw new Error('Action handlers must finish locally and cannot return a promise');
    }
    return {
      nodeId: node.id,
      label: node.label,
      status: 'succeeded',
      startedAt,
      finishedAt: new Date(),
      output,
    };
  } catch (err) {
    return {
      nodeId: node.id,
      label: node.label,
      status: 'failed',
      startedAt,
      finishedAt: new Date(),
      error: errorMessage(err),
    };
  }
}

/**
 * Run a validated graph locally. Handlers are the fixed Slack and Linear mocks.
 * `handlerOverrides` is only for tests and still cannot add a handler name.
 */
export function executeGraph(graphInput, triggerInput = DEFAULT_TRIGGER_PAYLOAD, handlerOverrides) {
  const graph = validateWorkflowGraph(graphInput);
  const input = cloneTriggerInput(triggerInput);
  const handlers = resolveHandlers(handlerOverrides);
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const upstreamIdsByNodeId = new Map(
    graph.nodes.map((node) => [
      node.id,
      new Set(getAccessibleUpstreamNodes(graph, node.id).map((upstream) => upstream.id)),
    ])
  );
  const records = [];
  const executed = new Set();
  const context = {
    trigger: input,
    steps: {},
  };
  let failed = false;

  function walk(nodeId) {
    if (failed || executed.has(nodeId)) return;
    const node = nodesById.get(nodeId);
    const accessibleIds = upstreamIdsByNodeId.get(nodeId) || new Set();
    const scopedSteps = {};
    for (const [stepId, stepOutput] of Object.entries(context.steps)) {
      if (accessibleIds.has(stepId)) {
        scopedSteps[stepId] = stepOutput;
      }
    }
    const nodeContext = {
      trigger: context.trigger,
      steps: scopedSteps,
    };
    const record = executeNode(node, nodeContext, handlers);
    records.push(record);
    executed.add(nodeId);
    if (record.status === 'succeeded' && record.output && typeof record.output === 'object') {
      context.steps[node.id] = record.output;
    }
    if (record.status === 'failed') {
      failed = true;
      return;
    }

    let edges = graph.edges.filter((edge) => edge.source === nodeId);
    if (node.type === 'condition') {
      const branch = record.output.matched ? 'match' : 'otherwise';
      edges = edges.filter((edge) => edge.sourceHandle === branch);
    }
    for (const edge of orderEdges(edges, nodesById)) {
      walk(edge.target);
      if (failed) return;
    }
  }

  const trigger = graph.nodes.find((node) => node.type === 'trigger');
  walk(trigger.id);

  for (const node of graph.nodes) {
    if (!executed.has(node.id)) {
      records.push({
        nodeId: node.id,
        label: node.label,
        status: 'skipped',
      });
    }
  }

  const failedRecord = records.find((record) => record.status === 'failed');
  return {
    status: failed ? 'failed' : 'succeeded',
    nodes: records,
    ...(failedRecord ? { error: failedRecord.error } : {}),
  };
}

export async function executeSavedWorkflow(workflow, triggerInput = DEFAULT_TRIGGER_PAYLOAD) {
  if (!workflow?.owner) {
    throw new Error('Workflow owner is required for execution');
  }
  const startedAt = new Date();
  let storedInput = {};
  try {
    storedInput = cloneTriggerInput(triggerInput);
  } catch (err) {
    storedInput = {};
    const run = await Run.create({
      owner: workflow.owner,
      workflow: workflow._id,
      workflowName: workflow.name,
      status: 'failed',
      startedAt,
      finishedAt: new Date(),
      triggerInput: storedInput,
      nodes: [],
      error: errorMessage(err),
    });
    return run;
  }

  const run = await Run.create({
    owner: workflow.owner,
    workflow: workflow._id,
    workflowName: workflow.name,
    status: 'running',
    startedAt,
    triggerInput: storedInput,
    nodes: [],
  });

  const runId = run._id.toString();
  activeRunIds.add(runId);
  try {
    const result = executeGraph(workflow.graph, storedInput);
    run.status = result.status;
    run.nodes = result.nodes;
    run.finishedAt = new Date();
    if (result.error) run.error = result.error;
    await run.save();
    return run;
  } catch (err) {
    run.status = 'failed';
    run.finishedAt = new Date();
    run.error = err instanceof GraphValidationError ? err.message : errorMessage(err);
    await run.save();
    return run;
  } finally {
    activeRunIds.delete(runId);
  }
}

export async function interruptStaleRuns(now = new Date(), { ownerId } = {}) {
  const cutoff = new Date(now.getTime() - STALE_RUN_THRESHOLD_MS);
  const filter = {
    status: 'running',
    startedAt: { $lt: cutoff },
  };
  if (ownerId) {
    filter.owner = ownerId;
  }
  const excludedIds = [...activeRunIds];
  if (excludedIds.length > 0) {
    filter._id = { $nin: excludedIds };
  }

  const result = await Run.updateMany(
    filter,
    {
      $set: {
        status: 'interrupted',
        finishedAt: now,
        error: INTERRUPTED_RUN_MESSAGE,
        'nodes.$[runningNode].status': 'failed',
        'nodes.$[runningNode].finishedAt': now,
        'nodes.$[runningNode].error': INTERRUPTED_NODE_MESSAGE,
      },
    },
    { arrayFilters: [{ 'runningNode.status': 'running' }] }
  );
  return result.modifiedCount;
}

export function startStaleRunRecovery({
  intervalMs = STALE_RUN_RECOVERY_INTERVAL_MS,
  logger = console,
} = {}) {
  let stopped = false;
  let sweepInProgress = false;

  const timer = setInterval(async () => {
    if (stopped || sweepInProgress || mongoose.connection.readyState !== 1) return;
    sweepInProgress = true;
    try {
      const interrupted = await interruptStaleRuns();
      if (interrupted > 0) {
        logger.info(`[Database] Recovered ${interrupted} stale run${interrupted === 1 ? '' : 's'} as interrupted.`);
      }
    } catch (err) {
      logger.error(`[Database] Stale run recovery failed: ${errorMessage(err)}`);
    } finally {
      sweepInProgress = false;
    }
  }, intervalMs);
  timer.unref();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
