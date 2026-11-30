import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDefaultWorkflowGraph,
  createLegacyDefaultWorkflowGraph,
  GraphValidationError,
  isValidConditionFieldPath,
  isUntouchedLegacyDefaultGraph,
  validateWorkflowGraph,
} from '../src/services/workflowGraph.js';

test('condition field paths use the same safe format as execution', () => {
  assert.equal(isValidConditionFieldPath('deployment.status'), true);

  for (const fieldPath of [
    '',
    'deployment..status',
    '.deployment.status',
    'deployment.status.',
    'deployment-status',
    'deployment.__proto__',
    'deployment.prototype',
    'deployment.constructor',
  ]) {
    assert.equal(isValidConditionFieldPath(fieldPath), false, `${fieldPath} should be rejected`);
  }
});

test('graph validation accepts valid condition paths and rejects invalid paths', () => {
  const validGraph = createDefaultWorkflowGraph();
  validGraph.nodes[1].config.field = 'deployment.status';
  assert.equal(validateWorkflowGraph(validGraph).nodes[1].config.field, 'deployment.status');

  const invalidCases = [
    ['', /config\.field must be a non-empty string/],
    ['deployment..status', /config\.field must be a safe dotted field path/],
    ['deployment.__proto__', /config\.field must be a safe dotted field path/],
  ];

  for (const [fieldPath, expectedMessage] of invalidCases) {
    const graph = createDefaultWorkflowGraph();
    graph.nodes[1].config.field = fieldPath;
    assert.throws(() => validateWorkflowGraph(graph), {
      name: GraphValidationError.name,
      message: expectedMessage,
    });
  }
});

test('graph validation rejects duplicate connections but accepts distinct condition branches', () => {
  const duplicateGraph = createDefaultWorkflowGraph();
  duplicateGraph.edges.push({
    ...duplicateGraph.edges[1],
    id: 'edge-duplicate-id',
  });
  assert.throws(() => validateWorkflowGraph(duplicateGraph), {
    name: GraphValidationError.name,
    message: 'duplicate workflow connections are not allowed',
  });

  const distinctBranchGraph = createDefaultWorkflowGraph();
  distinctBranchGraph.edges.push({
    id: 'edge-2-3-otherwise',
    source: 'step-2',
    target: 'step-3',
    sourceHandle: 'otherwise',
    label: 'otherwise',
  });
  assert.equal(validateWorkflowGraph(distinctBranchGraph).edges.length, 4);
});

test('default graph preserves the four canvas nodes, positions, and branches', () => {
  const graph = validateWorkflowGraph(createDefaultWorkflowGraph());

  assert.deepEqual(
    graph.nodes.map(({ id, type, label, position }) => ({ id, type, label, position })),
    [
      { id: 'step-1', type: 'trigger', label: 'Deployment status', position: { x: 36, y: 190 } },
      { id: 'step-2', type: 'condition', label: 'Production failure?', position: { x: 360, y: 190 } },
      { id: 'step-3', type: 'action', label: 'Notify #engineering', position: { x: 700, y: 110 } },
      { id: 'step-4', type: 'action', label: 'Create Linear incident issue', position: { x: 700, y: 290 } },
    ]
  );
  assert.equal(graph.edges.length, 3);
  assert.deepEqual(
    graph.edges.filter((edge) => edge.source === 'step-2').map((edge) => edge.target),
    ['step-3', 'step-4']
  );
  assert.ok(graph.edges.filter((edge) => edge.source === 'step-2').every(
    (edge) => edge.sourceHandle === 'match'
  ));
  assert.deepEqual(graph.nodes[1].config, {
    field: 'deployment.state',
    operator: 'equals',
    value: 'failure',
  });
});

test('legacy default detection only matches the untouched environment condition', () => {
  const legacy = createLegacyDefaultWorkflowGraph();
  assert.equal(legacy.nodes[1].config.field, 'deployment.environment');
  assert.equal(isUntouchedLegacyDefaultGraph(legacy), true);
  assert.equal(isUntouchedLegacyDefaultGraph(createDefaultWorkflowGraph()), false);

  const customized = createLegacyDefaultWorkflowGraph();
  customized.nodes[2].config.channel = '#ops';
  assert.equal(isUntouchedLegacyDefaultGraph(customized), false);

  const extraField = createLegacyDefaultWorkflowGraph();
  extraField.nodes[1].note = 'edited';
  assert.equal(isUntouchedLegacyDefaultGraph(extraField), false);
});

test('graph validation rejects malformed or unsafe graphs', async (t) => {
  const invalidCases = [
    ['missing nodes', /graph\.nodes/, (graph) => { graph.nodes = []; }],
    ['duplicate node IDs', /duplicated/, (graph) => { graph.nodes[1].id = graph.nodes[0].id; }],
    ['unsupported node types', /type must be/, (graph) => { graph.nodes[1].type = 'script'; }],
    ['dangling edge endpoints', /does not exist/, (graph) => { graph.edges[0].target = 'missing-node'; }],
    ['cycles', /cycles/, (graph) => {
      graph.nodes.push({
        id: 'step-5',
        type: 'condition',
        label: 'Second condition',
        position: { x: 360, y: 380 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failure' },
      });
      graph.edges.push(
        { id: 'edge-2-5-otherwise', source: 'step-2', target: 'step-5', sourceHandle: 'otherwise' },
        { id: 'edge-5-2-match', source: 'step-5', target: 'step-2', sourceHandle: 'match' }
      );
    }],
    ['unreachable nodes', /reachable from the trigger/, (graph) => {
      graph.nodes.push({
        id: 'step-5',
        type: 'action',
        label: 'Disconnected action',
        position: { x: 900, y: 400 },
        config: { handler: 'mock.slack.notify', channel: '#test' },
      });
    }],
    ['unsupported condition operators', /operator must be/, (graph) => { graph.nodes[1].config.operator = 'eval'; }],
    ['unsupported action handlers', /not supported/, (graph) => { graph.nodes[2].config.handler = 'shell.exec'; }],
    ['condition without a match path', /must have a match edge/, (graph) => { graph.edges.splice(1); }],
    ['non-finite coordinates', /finite x and y coordinates/, (graph) => { graph.nodes[0].position.x = Number.NaN; }],
  ];

  for (const [description, expectedMessage, mutate] of invalidCases) {
    await t.test(description, () => {
      const graph = structuredClone(createDefaultWorkflowGraph());
      mutate(graph);
      assert.throws(() => validateWorkflowGraph(graph), {
        name: GraphValidationError.name,
        message: expectedMessage,
      });
    });
  }
});
