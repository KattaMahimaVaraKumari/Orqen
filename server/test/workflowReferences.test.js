import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAccessibleUpstreamNodes,
  getNodeExposedOutputFields,
  validateNodeReferences,
  validateWorkflowReferences,
} from '../src/services/workflowReferences.js';
import {
  GraphValidationError,
  validateWorkflowGraph,
} from '../src/services/workflowGraph.js';
import { executeGraph } from '../src/services/executionEngine.js';

function createBranchingGraph() {
  return {
    nodes: [
      {
        id: 'trigger-1',
        type: 'trigger',
        label: 'Deploy Webhook',
        position: { x: 0, y: 0 },
        config: { event: 'deployment.finished' },
      },
      {
        id: 'cond-1',
        type: 'condition',
        label: 'Production?',
        position: { x: 200, y: 0 },
        config: { field: 'deployment.environment', operator: 'equals', value: 'production' },
      },
      {
        id: 'cond-2',
        type: 'condition',
        label: 'Failed?',
        position: { x: 400, y: -80 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failed' },
      },
      {
        id: 'act-slack-match',
        type: 'action',
        label: 'Alert Oncall',
        position: { x: 600, y: -80 },
        config: {
          handler: 'mock.slack.notify',
          channel: '#alerts',
          detail: 'Service {{trigger.deployment.service}} failed ({{steps.cond-2.actual}})',
        },
      },
      {
        id: 'act-linear-match',
        type: 'action',
        label: 'Open Incident',
        position: { x: 600, y: 20 },
        config: {
          handler: 'mock.linear.createIssue',
          title: 'Incident: {{trigger.deployment.service}}',
          detail: 'Slack {{steps.act-slack-match.channel}} notified for {{steps.cond-2.expected}}',
        },
      },
      {
        id: 'act-other-branch',
        type: 'action',
        label: 'Staging Log',
        position: { x: 400, y: 140 },
        config: {
          handler: 'mock.slack.notify',
          channel: '#staging',
          detail: 'Env {{steps.cond-1.actual}} trigger={{steps.trigger-1.event}}',
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'trigger-1', target: 'cond-1' },
      { id: 'e2', source: 'cond-1', sourceHandle: 'match', target: 'cond-2' },
      { id: 'e3', source: 'cond-2', sourceHandle: 'match', target: 'act-slack-match' },
      { id: 'e4', source: 'cond-2', sourceHandle: 'match', target: 'act-linear-match' },
      { id: 'e5', source: 'cond-1', sourceHandle: 'otherwise', target: 'act-other-branch' },
    ],
  };
}

test('getAccessibleUpstreamNodes returns direct and transitive upstream nodes plus same-branch preceding Slack action', () => {
  const graph = createBranchingGraph();

  const slackUpstreamIds = getAccessibleUpstreamNodes(graph, 'act-slack-match').map((n) => n.id);
  assert.deepEqual(slackUpstreamIds, ['trigger-1', 'cond-1', 'cond-2']);

  const linearUpstreamIds = getAccessibleUpstreamNodes(graph, 'act-linear-match').map((n) => n.id);
  assert.deepEqual(linearUpstreamIds, ['trigger-1', 'cond-1', 'cond-2', 'act-slack-match']);

  const otherBranchUpstreamIds = getAccessibleUpstreamNodes(graph, 'act-other-branch').map((n) => n.id);
  assert.deepEqual(otherBranchUpstreamIds, ['trigger-1', 'cond-1']);
});

test('getNodeExposedOutputFields reflects trigger, condition, and mock action schemas', () => {
  assert.deepEqual(getNodeExposedOutputFields({ type: 'trigger' }), ['event', 'accepted']);
  assert.deepEqual(
    getNodeExposedOutputFields({ type: 'condition' }),
    ['actual', 'matched', 'expected', 'field', 'operator']
  );
  assert.deepEqual(
    getNodeExposedOutputFields({ type: 'action', config: { handler: 'mock.slack.notify' } }),
    ['channel', 'delivered', 'message', 'handler']
  );
  assert.deepEqual(
    getNodeExposedOutputFields({ type: 'action', config: { handler: 'mock.linear.createIssue' } }),
    ['issueKey', 'title', 'detail', 'created', 'handler']
  );
});

test('validateWorkflowGraph with validateReferences accepts valid upstream and same-branch references', () => {
  const graph = createBranchingGraph();
  const validated = validateWorkflowGraph(graph, { validateReferences: true });
  assert.equal(validated.nodes.length, 6);
  assert.equal(validateWorkflowReferences(graph), '');
});

test('validateNodeReferences rejects disconnected, unrelated-branch, and downstream references', () => {
  const graph = createBranchingGraph();
  graph.nodes.push({
    id: 'act-disconnected',
    type: 'action',
    label: 'Isolated Step',
    position: { x: 800, y: 200 },
    config: { handler: 'mock.slack.notify', channel: '#ops', detail: 'orphan' },
  });

  // Referencing a disconnected node
  const refDisconnected = {
    ...graph.nodes.find((n) => n.id === 'act-slack-match'),
    config: {
      handler: 'mock.slack.notify',
      channel: '#alerts',
      detail: 'Hello {{steps.act-disconnected.channel}}',
    },
  };
  assert.match(validateNodeReferences(graph, refDisconnected), /not an accessible upstream step/);

  // Disconnected node referencing trigger.* without upstream trigger path
  const disconnectedUsingTrigger = {
    ...graph.nodes.find((n) => n.id === 'act-disconnected'),
    config: {
      handler: 'mock.slack.notify',
      channel: '#ops',
      detail: 'Service {{trigger.deployment.service}}',
    },
  };
  assert.match(validateNodeReferences(graph, disconnectedUsingTrigger), /requires an upstream trigger node/);

  // Otherwise branch referencing match branch node
  const crossBranchRef = {
    ...graph.nodes.find((n) => n.id === 'act-other-branch'),
    config: {
      handler: 'mock.slack.notify',
      channel: '#staging',
      detail: 'Leaked {{steps.cond-2.actual}}',
    },
  };
  assert.match(validateNodeReferences(graph, crossBranchRef), /not an accessible upstream step/);

  // Slack referencing sibling Linear that runs after Slack in handler order
  const reverseSiblingRef = {
    ...graph.nodes.find((n) => n.id === 'act-slack-match'),
    config: {
      handler: 'mock.slack.notify',
      channel: '#alerts',
      detail: 'Issue {{steps.act-linear-match.issueKey}}',
    },
  };
  assert.match(validateNodeReferences(graph, reverseSiblingRef), /not an accessible upstream step/);
});

test('validateNodeReferences rejects self-references, unknown nodes, invalid fields, blocked segments, and malformed braces', () => {
  const graph = createBranchingGraph();
  const targetNode = graph.nodes.find((n) => n.id === 'act-slack-match');

  assert.match(
    validateNodeReferences(graph, {
      ...targetNode,
      config: { ...targetNode.config, detail: '{{steps.act-slack-match.channel}}' },
    }),
    /cannot reference its own output/
  );

  assert.match(
    validateNodeReferences(graph, {
      ...targetNode,
      config: { ...targetNode.config, detail: '{{steps.step-999.channel}}' },
    }),
    /missing step/
  );

  assert.match(
    validateNodeReferences(graph, {
      ...targetNode,
      config: { ...targetNode.config, detail: '{{steps.cond-2.nonexistentField}}' },
    }),
    /does not expose output field/
  );

  assert.match(
    validateNodeReferences(graph, {
      ...targetNode,
      config: { ...targetNode.config, detail: '{{trigger.__proto__.polluted}}' },
    }),
    /not a valid reference path/
  );

  assert.match(
    validateNodeReferences(graph, {
      ...targetNode,
      config: { ...targetNode.config, detail: '{{env.SECRET}}' },
    }),
    /must start with "trigger\." or "steps\."/
  );

  assert.match(
    validateNodeReferences(graph, {
      ...targetNode,
      config: { ...targetNode.config, detail: 'broken {{trigger.deployment.service' },
    }),
    /matching \{\{\.\.\.\}\} braces/
  );

  const invalidGraph = createBranchingGraph();
  invalidGraph.nodes[3].config.detail = 'Missing {{steps.missing-node.value}}';
  assert.throws(
    () => validateWorkflowGraph(invalidGraph, { validateReferences: true }),
    GraphValidationError
  );
});

test('getAccessibleUpstreamNodes handles empty graphs, missing target nodes, invalid edges, and cycles safely', () => {
  assert.deepEqual(getAccessibleUpstreamNodes(null, 'a'), []);
  assert.deepEqual(getAccessibleUpstreamNodes({}, 'a'), []);
  assert.deepEqual(getAccessibleUpstreamNodes({ nodes: [], edges: [] }, 'a'), []);

  const cyclicGraph = {
    nodes: [
      { id: 'a', type: 'trigger', label: 'Start', config: { event: 'manual' } },
      { id: 'b', type: 'condition', label: 'Check', config: { field: 'x', operator: 'equals', value: 'y' } },
    ],
    edges: [
      { id: 'e1', source: 'a', target: 'b' },
      { id: 'e2', source: 'b', target: 'a' },
      { id: 'e3', source: 'b', target: 'missing-node' },
      { id: 'e4', source: null, target: 'b' },
      { id: 'e5', source: 'b', target: 'b' },
    ],
  };

  assert.deepEqual(getAccessibleUpstreamNodes(cyclicGraph, 'missing'), []);
  assert.deepEqual(getAccessibleUpstreamNodes(cyclicGraph, 'b').map((n) => n.id), ['a']);
  assert.deepEqual(getAccessibleUpstreamNodes(cyclicGraph, 'a').map((n) => n.id), ['b']);
});

test('executeGraph scopes runtime step outputs strictly to accessible upstream nodes', () => {
  // Subtree C1 -> C2 -> Slack executes before sibling C1 -> Linear.
  // Linear is on C1's branch (not downstream of C2/Slack), so Slack output must NOT leak into Linear.
  const graph = {
    nodes: [
      { id: 't1', type: 'trigger', label: 'Trigger', position: { x: 0, y: 0 }, config: { event: 'deploy' } },
      { id: 'c1', type: 'condition', label: 'Env', position: { x: 100, y: 0 }, config: { field: 'env', operator: 'equals', value: 'prod' } },
      { id: 'c2', type: 'condition', label: 'Alert', position: { x: 200, y: -50 }, config: { field: 'alert', operator: 'equals', value: true } },
      { id: 's1', type: 'action', label: 'Slack', position: { x: 300, y: -50 }, config: { handler: 'mock.slack.notify', channel: '#prod-alerts', detail: 'Alerted' } },
      { id: 'l1', type: 'action', label: 'Linear', position: { x: 300, y: 50 }, config: { handler: 'mock.linear.createIssue', title: 'Audit {{steps.c1.actual}}', detail: 'Slack=[{{steps.s1.channel}}]' } },
    ],
    edges: [
      { id: 'e1', source: 't1', target: 'c1' },
      { id: 'e2', source: 'c1', sourceHandle: 'match', target: 'c2' },
      { id: 'e3', source: 'c2', sourceHandle: 'match', target: 's1' },
      { id: 'e4', source: 'c1', sourceHandle: 'match', target: 'l1' },
    ],
  };

  // Strict validation rejects the cross-branch reference
  assert.throws(
    () => validateWorkflowGraph(graph, { validateReferences: true }),
    /not an accessible upstream step/
  );

  // Legacy execution compatibility mode runs safely without throwing and does not leak unrelated s1 output
  const result = executeGraph(graph, { env: 'prod', alert: true });
  assert.equal(result.status, 'succeeded');
  const linearStep = result.nodes.find((step) => step.nodeId === 'l1');
  assert.equal(linearStep.output.title, 'Audit prod');
  assert.equal(linearStep.output.detail, 'Slack=[]');
});
