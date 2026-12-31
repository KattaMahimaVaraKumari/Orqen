import { validateWorkflowReferences } from './workflowReferences.js';

const MAX_NODES = 50;
const MAX_EDGES = 100;
const MAX_COORDINATE = 10000;
const CONDITION_OPERATORS = new Set(['equals', 'notEquals']);
const CONDITION_FIELD_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const BLOCKED_CONDITION_FIELD_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);
const ACTION_HANDLERS = new Set([
  'mock.slack.notify',
  'mock.linear.createIssue',
]);

export class GraphValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GraphValidationError';
  }
}

export function isValidConditionFieldPath(fieldPath) {
  return typeof fieldPath === 'string'
    && CONDITION_FIELD_PATH.test(fieldPath)
    && !fieldPath.split('.').some((segment) => BLOCKED_CONDITION_FIELD_SEGMENTS.has(segment));
}

const LEGACY_DEFAULT_CONDITION = {
  field: 'deployment.environment',
  operator: 'equals',
  value: 'production',
};

/**
 * Previous default graph, before the condition checked a real failure state.
 * Used only to recognize untouched saved copies. Not a graph we create anymore.
 */
export function createLegacyDefaultWorkflowGraph() {
  const graph = createDefaultWorkflowGraph();
  const condition = graph.nodes.find((node) => node.id === 'step-2');
  condition.config = { ...LEGACY_DEFAULT_CONDITION };
  return graph;
}

function asPlain(value) {
  if (value && typeof value.toObject === 'function') {
    return value.toObject({ virtuals: false, versionKey: false });
  }
  return value;
}

function presentEntries(value) {
  const plain = asPlain(value);
  if (!plain || typeof plain !== 'object' || Array.isArray(plain)) return null;
  return Object.entries(plain).filter(([, entry]) => entry !== undefined && entry !== null);
}

function samePlainValue(left, right) {
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => samePlainValue(item, right[index]));
  }
  const leftEntries = presentEntries(left);
  const rightEntries = presentEntries(right);
  if (leftEntries && rightEntries) {
    if (leftEntries.length !== rightEntries.length) return false;
    const rightMap = new Map(rightEntries);
    return leftEntries.every(([key, entry]) => rightMap.has(key) && samePlainValue(entry, rightMap.get(key)));
  }
  return Object.is(left, right);
}

/**
 * True only when the saved graph is still an exact copy of the old default,
 * including the environment-only condition. Any extra or changed field returns false.
 */
export function isUntouchedLegacyDefaultGraph(graph) {
  const candidate = asPlain(graph);
  const legacy = createLegacyDefaultWorkflowGraph();
  if (!candidate || !samePlainValue(
    { nodes: candidate.nodes, edges: candidate.edges },
    { nodes: legacy.nodes, edges: legacy.edges }
  )) {
    return false;
  }
  const topLevel = presentEntries(candidate);
  return Array.isArray(topLevel) && topLevel.every(([key]) => key === 'nodes' || key === 'edges');
}

export function createDefaultWorkflowGraph() {
  return {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Deployment status',
        position: { x: 36, y: 190 },
        config: {
          event: 'GitHub deployment_status',
          detail: 'acme / storefront',
        },
      },
      {
        id: 'step-2',
        type: 'condition',
        label: 'Production failure?',
        position: { x: 360, y: 190 },
        config: {
          field: 'deployment.state',
          operator: 'equals',
          value: 'failure',
        },
      },
      {
        id: 'step-3',
        type: 'action',
        label: 'Notify #engineering',
        position: { x: 700, y: 110 },
        config: {
          handler: 'mock.slack.notify',
          channel: '#engineering',
          detail: 'Slack message with incident payload',
        },
      },
      {
        id: 'step-4',
        type: 'action',
        label: 'Create Linear incident issue',
        position: { x: 700, y: 290 },
        config: {
          handler: 'mock.linear.createIssue',
          title: 'Production Deploy Failed',
          detail: 'Title: "Production Deploy Failed"',
        },
      },
    ],
    edges: [
      {
        id: 'edge-1-2',
        source: 'step-1',
        target: 'step-2',
      },
      {
        id: 'edge-2-3-match',
        source: 'step-2',
        target: 'step-3',
        sourceHandle: 'match',
        label: 'match',
      },
      {
        id: 'edge-2-4-match',
        source: 'step-2',
        target: 'step-4',
        sourceHandle: 'match',
        label: 'match',
      },
    ],
  };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireText(value, field, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new GraphValidationError(`${field} must be a non-empty string`);
  }
  const text = value.trim();
  if (text.length > maxLength) {
    throw new GraphValidationError(`${field} must be ${maxLength} characters or fewer`);
  }
  return text;
}

function normalizeConfig(type, config, index) {
  if (!isRecord(config)) {
    throw new GraphValidationError(`nodes[${index}].config must be an object`);
  }

  if (type === 'trigger') {
    return {
      event: requireText(config.event, `nodes[${index}].config.event`, 200),
      ...(config.detail === undefined
        ? {}
        : { detail: requireText(config.detail, `nodes[${index}].config.detail`, 500) }),
    };
  }

  if (type === 'condition') {
    const field = requireText(config.field, `nodes[${index}].config.field`, 200);
    if (!isValidConditionFieldPath(config.field)) {
      throw new GraphValidationError(
        `nodes[${index}].config.field must be a safe dotted field path`
      );
    }
    if (!CONDITION_OPERATORS.has(config.operator)) {
      throw new GraphValidationError(
        `nodes[${index}].config.operator must be equals or notEquals`
      );
    }
    if (!['string', 'boolean'].includes(typeof config.value)
      && !(typeof config.value === 'number' && Number.isFinite(config.value))) {
      throw new GraphValidationError(`nodes[${index}].config.value must be a string, number, or boolean`);
    }
    return { field, operator: config.operator, value: config.value };
  }

  const handler = requireText(config.handler, `nodes[${index}].config.handler`, 100);
  if (!ACTION_HANDLERS.has(handler)) {
    throw new GraphValidationError(`nodes[${index}].config.handler is not supported`);
  }
  if (handler === 'mock.slack.notify') {
    return {
      handler,
      channel: requireText(config.channel, `nodes[${index}].config.channel`, 100),
      ...(config.detail === undefined
        ? {}
        : { detail: requireText(config.detail, `nodes[${index}].config.detail`, 500) }),
    };
  }
  return {
    handler,
    title: requireText(config.title, `nodes[${index}].config.title`, 200),
    ...(config.detail === undefined
      ? {}
      : { detail: requireText(config.detail, `nodes[${index}].config.detail`, 500) }),
  };
}

export function validateWorkflowGraph(input, { validateReferences = false } = {}) {
  if (!isRecord(input)) {
    throw new GraphValidationError('graph must be an object');
  }
  if (!Array.isArray(input.nodes) || input.nodes.length === 0 || input.nodes.length > MAX_NODES) {
    throw new GraphValidationError(`graph.nodes must contain between 1 and ${MAX_NODES} nodes`);
  }
  if (!Array.isArray(input.edges) || input.edges.length > MAX_EDGES) {
    throw new GraphValidationError(`graph.edges must contain no more than ${MAX_EDGES} edges`);
  }

  const nodeIds = new Set();
  const nodes = input.nodes.map((node, index) => {
    if (!isRecord(node)) {
      throw new GraphValidationError(`nodes[${index}] must be an object`);
    }
    const id = requireText(node.id, `nodes[${index}].id`, 100);
    if (nodeIds.has(id)) {
      throw new GraphValidationError(`node id "${id}" is duplicated`);
    }
    nodeIds.add(id);

    if (!['trigger', 'condition', 'action'].includes(node.type)) {
      throw new GraphValidationError(`nodes[${index}].type must be trigger, condition, or action`);
    }
    if (!isRecord(node.position)
      || !Number.isFinite(node.position.x)
      || !Number.isFinite(node.position.y)
      || Math.abs(node.position.x) > MAX_COORDINATE
      || Math.abs(node.position.y) > MAX_COORDINATE) {
      throw new GraphValidationError(`nodes[${index}].position must contain finite x and y coordinates within ±${MAX_COORDINATE}`);
    }

    return {
      id,
      type: node.type,
      label: requireText(node.label, `nodes[${index}].label`, 120),
      position: { x: node.position.x, y: node.position.y },
      config: normalizeConfig(node.type, node.config, index),
    };
  });

  const triggers = nodes.filter((node) => node.type === 'trigger');
  if (triggers.length !== 1) {
    throw new GraphValidationError('graph must contain exactly one trigger node');
  }

  const edgesById = new Set();
  const edgeKeys = new Set();
  const edges = input.edges.map((edge, index) => {
    if (!isRecord(edge)) {
      throw new GraphValidationError(`edges[${index}] must be an object`);
    }
    const id = requireText(edge.id, `edges[${index}].id`, 100);
    if (edgesById.has(id)) {
      throw new GraphValidationError(`edge id "${id}" is duplicated`);
    }
    edgesById.add(id);
    const source = requireText(edge.source, `edges[${index}].source`, 100);
    const target = requireText(edge.target, `edges[${index}].target`, 100);
    if (!nodeIds.has(source) || !nodeIds.has(target)) {
      throw new GraphValidationError(`edge "${id}" references a node that does not exist`);
    }
    if (source === target) {
      throw new GraphValidationError(`edge "${id}" cannot connect a node to itself`);
    }

    const sourceNode = nodes.find((node) => node.id === source);
    const sourceHandle = edge.sourceHandle;
    if (sourceNode.type === 'condition') {
      if (!['match', 'otherwise'].includes(sourceHandle)) {
        throw new GraphValidationError(`edge "${id}" from a condition must use match or otherwise`);
      }
    } else if (sourceHandle !== undefined) {
      throw new GraphValidationError(`edge "${id}" from a ${sourceNode.type} cannot use a source handle`);
    }
    if (sourceNode.type === 'action') {
      throw new GraphValidationError(`action node "${source}" cannot have outgoing edges`);
    }

    const edgeKey = `${source}\u0000${target}\u0000${sourceHandle || ''}`;
    if (edgeKeys.has(edgeKey)) {
      throw new GraphValidationError('duplicate workflow connections are not allowed');
    }
    edgeKeys.add(edgeKey);

    const label = edge.label === undefined
      ? undefined
      : requireText(edge.label, `edges[${index}].label`, 120);
    return {
      id,
      source,
      target,
      ...(sourceHandle === undefined ? {} : { sourceHandle }),
      ...(label === undefined ? {} : { label }),
    };
  });

  const triggerId = triggers[0].id;
  if (edges.some((edge) => edge.target === triggerId)) {
    throw new GraphValidationError('trigger node cannot have incoming edges');
  }

  for (const condition of nodes.filter((node) => node.type === 'condition')) {
    if (!edges.some((edge) => edge.source === condition.id && edge.sourceHandle === 'match')) {
      throw new GraphValidationError(`condition node "${condition.id}" must have a match edge`);
    }
  }

  const adjacency = new Map(nodes.map((node) => [node.id, []]));
  for (const edge of edges) {
    adjacency.get(edge.source).push(edge.target);
  }

  const visited = new Set();
  const active = new Set();
  function visit(nodeId) {
    if (active.has(nodeId)) {
      throw new GraphValidationError('graph cannot contain cycles');
    }
    if (visited.has(nodeId)) return;
    active.add(nodeId);
    for (const target of adjacency.get(nodeId)) {
      visit(target);
    }
    active.delete(nodeId);
    visited.add(nodeId);
  }
  visit(triggerId);

  if (visited.size !== nodes.length) {
    throw new GraphValidationError('every graph node must be reachable from the trigger');
  }

  if (validateReferences) {
    const referenceError = validateWorkflowReferences({ nodes, edges });
    if (referenceError) {
      throw new GraphValidationError(referenceError);
    }
  }

  return { nodes, edges };
}

export {
  getAccessibleUpstreamNodes,
  validateNodeReferences,
  validateWorkflowReferences,
} from './workflowReferences.js';
