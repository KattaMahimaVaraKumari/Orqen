import { ACTION_HANDLER_ORDER, LINEAR_HANDLER, SLACK_HANDLER } from './mockHandlers.js';

const TEMPLATE_SEGMENT_PATTERN = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const TEMPLATE_TOKEN_PATTERN = /\{\{([\s\S]*?)\}\}/g;
const BLOCKED_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);
const RESOLVABLE_CONFIG_FIELDS = ['channel', 'title', 'detail'];

const NODE_OUTPUT_SCHEMAS = Object.freeze({
  trigger: Object.freeze(['event', 'accepted']),
  condition: Object.freeze(['actual', 'matched', 'expected', 'field', 'operator']),
  [SLACK_HANDLER]: Object.freeze(['channel', 'delivered', 'message', 'handler']),
  [LINEAR_HANDLER]: Object.freeze(['issueKey', 'title', 'detail', 'created', 'handler']),
});

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isSafeReferencePath(fieldPath) {
  return typeof fieldPath === 'string'
    && fieldPath.length > 0
    && TEMPLATE_SEGMENT_PATTERN.test(fieldPath)
    && !fieldPath.split('.').some((segment) => BLOCKED_SEGMENTS.has(segment));
}

export function getNodeExposedOutputFields(node) {
  if (!isRecord(node) || typeof node.type !== 'string') return [];
  if (node.type === 'trigger') return [...NODE_OUTPUT_SCHEMAS.trigger];
  if (node.type === 'condition') return [...NODE_OUTPUT_SCHEMAS.condition];
  if (node.type === 'action') {
    const handler = node.config?.handler;
    if (typeof handler === 'string' && Object.hasOwn(NODE_OUTPUT_SCHEMAS, handler)) {
      return [...NODE_OUTPUT_SCHEMAS[handler]];
    }
  }
  return [];
}

function getHandlerOrderRank(node) {
  if (!isRecord(node) || node.type !== 'action') return -1;
  return ACTION_HANDLER_ORDER.indexOf(node.config?.handler);
}

function normalizeGraphLookups(graph) {
  if (!isRecord(graph) || !Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    return null;
  }

  const orderedNodes = [];
  const nodesById = new Map();
  for (const node of graph.nodes) {
    if (!isRecord(node) || typeof node.id !== 'string' || !node.id.trim()) continue;
    if (nodesById.has(node.id)) continue;
    nodesById.set(node.id, node);
    orderedNodes.push(node);
  }
  if (nodesById.size === 0) return null;

  const incomingByTarget = new Map();
  const branchGroups = new Map();
  const rawEdges = Array.isArray(graph.edges) ? graph.edges : [];
  for (const edge of rawEdges) {
    if (!isRecord(edge)) continue;
    const source = typeof edge.source === 'string' ? edge.source : '';
    const target = typeof edge.target === 'string' ? edge.target : '';
    if (!source || !target || source === target) continue;
    if (!nodesById.has(source) || !nodesById.has(target)) continue;

    const sourceHandle = typeof edge.sourceHandle === 'string' ? edge.sourceHandle : '';
    if (!incomingByTarget.has(target)) incomingByTarget.set(target, []);
    incomingByTarget.get(target).push({ source, target, sourceHandle });

    const branchKey = `${source}\u0000${sourceHandle}`;
    if (!branchGroups.has(branchKey)) branchGroups.set(branchKey, []);
    branchGroups.get(branchKey).push(target);
  }

  return { orderedNodes, nodesById, incomingByTarget, branchGroups };
}

/**
 * Determine which upstream nodes are accessible to `targetNodeId` through graph
 * connections, handling missing nodes, invalid edges, empty graphs, and cycles.
 *
 * Includes:
 * 1. Direct and transitive upstream predecessors along incoming edges.
 * 2. Preceding sibling actions on the exact same incoming `(source, sourceHandle)`
 *    connection when execution order (`ACTION_HANDLER_ORDER`) guarantees they finish first.
 */
export function getAccessibleUpstreamNodes(graph, targetNodeId) {
  if (typeof targetNodeId !== 'string' || !targetNodeId.trim()) return [];
  const lookups = normalizeGraphLookups(graph);
  if (!lookups || !lookups.nodesById.has(targetNodeId)) return [];

  const { orderedNodes, nodesById, incomingByTarget, branchGroups } = lookups;
  const targetNode = nodesById.get(targetNodeId);

  const visited = new Set([targetNodeId]);
  const accessibleIds = new Set();
  const queue = [targetNodeId];

  while (queue.length > 0) {
    const currentId = queue.shift();
    const incomingEdges = incomingByTarget.get(currentId) || [];
    for (const edge of incomingEdges) {
      if (!visited.has(edge.source)) {
        visited.add(edge.source);
        accessibleIds.add(edge.source);
        queue.push(edge.source);
      }
    }
  }

  if (targetNode.type === 'action') {
    const targetRank = getHandlerOrderRank(targetNode);
    if (targetRank > 0) {
      const targetIncoming = incomingByTarget.get(targetNodeId) || [];
      for (const edge of targetIncoming) {
        const branchKey = `${edge.source}\u0000${edge.sourceHandle}`;
        const siblingIds = branchGroups.get(branchKey) || [];
        for (const siblingId of siblingIds) {
          if (siblingId === targetNodeId) continue;
          const siblingNode = nodesById.get(siblingId);
          const siblingRank = getHandlerOrderRank(siblingNode);
          if (siblingRank !== -1 && siblingRank < targetRank) {
            accessibleIds.add(siblingId);
          }
        }
      }
    }
  }

  return orderedNodes.filter((node) => accessibleIds.has(node.id));
}

export function extractTemplateReferences(text) {
  if (typeof text !== 'string' || (!text.includes('{{') && !text.includes('}}'))) {
    return { expressions: [], malformedError: '' };
  }

  const expressions = [];
  let cursor = 0;
  TEMPLATE_TOKEN_PATTERN.lastIndex = 0;
  let match;
  while ((match = TEMPLATE_TOKEN_PATTERN.exec(text)) !== null) {
    const preceding = text.slice(cursor, match.index);
    if (preceding.includes('{{') || preceding.includes('}}')) {
      return {
        expressions: [],
        malformedError: 'Reference placeholders must use matching {{...}} braces.',
      };
    }
    const rawExpression = match[1].trim();
    if (!rawExpression || rawExpression.includes('{{')) {
      return {
        expressions: [],
        malformedError: 'Reference placeholders must contain a valid {{trigger.field}} or {{steps.nodeId.field}} path.',
      };
    }
    expressions.push(rawExpression);
    cursor = match.index + match[0].length;
  }

  const trailing = text.slice(cursor);
  if (trailing.includes('{{') || trailing.includes('}}')) {
    return {
      expressions: [],
      malformedError: 'Reference placeholders must use matching {{...}} braces.',
    };
  }

  return { expressions, malformedError: '' };
}

export function validateNodeReferences(graph, node) {
  if (!isRecord(node) || node.type !== 'action' || !isRecord(node.config)) {
    return '';
  }

  const upstreamNodes = getAccessibleUpstreamNodes(graph, node.id);
  const upstreamById = new Map(upstreamNodes.map((candidate) => [candidate.id, candidate]));
  const nodesById = new Map(
    (Array.isArray(graph?.nodes) ? graph.nodes : [])
      .filter((candidate) => isRecord(candidate) && typeof candidate.id === 'string')
      .map((candidate) => [candidate.id, candidate])
  );
  const hasUpstreamTrigger = upstreamNodes.some((candidate) => candidate.type === 'trigger');

  for (const field of RESOLVABLE_CONFIG_FIELDS) {
    const value = node.config[field];
    if (typeof value !== 'string' || (!value.includes('{{') && !value.includes('}}'))) {
      continue;
    }

    const { expressions, malformedError } = extractTemplateReferences(value);
    if (malformedError) return malformedError;

    for (const expression of expressions) {
      if (!isSafeReferencePath(expression)) {
        return `Reference "{{${expression}}}" is not a valid reference path.`;
      }

      if (expression.startsWith('trigger.')) {
        if (!hasUpstreamTrigger) {
          return `Reference "{{${expression}}}" requires an upstream trigger node.`;
        }
        const subPath = expression.slice('trigger.'.length);
        if (!isSafeReferencePath(subPath)) {
          return `Reference "{{${expression}}}" must specify a valid trigger field path.`;
        }
        continue;
      }

      if (!expression.startsWith('steps.')) {
        return `Reference "{{${expression}}}" must start with "trigger." or "steps.".`;
      }

      const parts = expression.split('.');
      if (parts.length !== 3 || !parts[1] || !parts[2]) {
        return `Reference "{{${expression}}}" must follow {{steps.<nodeId>.<field>}}.`;
      }

      const [, targetStepId, outputField] = parts;
      if (targetStepId === node.id) {
        return `Step "${node.label || node.id}" cannot reference its own output.`;
      }

      if (!nodesById.has(targetStepId)) {
        return `Reference "{{${expression}}}" points to a missing step "${targetStepId}".`;
      }

      const upstreamStep = upstreamById.get(targetStepId);
      if (!upstreamStep) {
        return `Step "${targetStepId}" is not an accessible upstream step for "${node.label || node.id}".`;
      }

      const exposedFields = getNodeExposedOutputFields(upstreamStep);
      if (!exposedFields.includes(outputField)) {
        return `Step "${upstreamStep.label || upstreamStep.id}" does not expose output field "${outputField}".`;
      }
    }
  }

  return '';
}

export function validateWorkflowReferences(graph) {
  if (!isRecord(graph) || !Array.isArray(graph.nodes)) {
    return 'Workflow graph must contain nodes and edges.';
  }
  for (const node of graph.nodes) {
    const error = validateNodeReferences(graph, node);
    if (error) return error;
  }
  return '';
}
