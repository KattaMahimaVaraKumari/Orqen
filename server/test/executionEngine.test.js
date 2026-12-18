import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import {
  ALTERNATE_TRIGGER_PAYLOAD,
  DEFAULT_TRIGGER_PAYLOAD,
  evaluateCondition,
  executeGraph,
  executeSavedWorkflow,
  interruptStaleRuns,
  readFieldPath,
  startStaleRunRecovery,
  STALE_RUN_THRESHOLD_MS,
} from '../src/services/executionEngine.js';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';
import { SLACK_HANDLER, LINEAR_HANDLER } from '../src/services/mockHandlers.js';

process.env.MONGO_URI = `mongodb://localhost:27017/orqen_execution_test_${process.pid}`;

const [{ default: Workflow }, { default: Run }, { migrateUntouchedDefaultConditions }] = await Promise.all([
  import('../src/models/workflow.model.js'),
  import('../src/models/run.model.js'),
  import('../src/services/seedWorkflows.js'),
]);

function actionHandlers(result) {
  return result.nodes
    .filter((node) => node.output?.handler)
    .map((node) => node.output.handler);
}

async function withDatabase(callback) {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    await callback();
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
}

function createRunningRun(workflow, startedAt, nodes = []) {
  return Run.create({
    owner: workflow.owner,
    workflow: workflow._id,
    workflowName: workflow.name,
    status: 'running',
    startedAt,
    triggerInput: DEFAULT_TRIGGER_PAYLOAD,
    nodes,
  });
}

async function waitFor(predicate, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('Timed out waiting for expected run recovery state');
}

test('matching production failure runs Slack and then Linear', () => {
  const result = executeGraph(createDefaultWorkflowGraph(), DEFAULT_TRIGGER_PAYLOAD);
  const condition = result.nodes.find((node) => node.nodeId === 'step-2');

  assert.equal(result.status, 'succeeded');
  assert.equal(condition.output.matched, true);
  assert.equal(condition.output.actual, 'failure');
  assert.deepEqual(actionHandlers(result), [SLACK_HANDLER, LINEAR_HANDLER]);
  assert.equal(result.nodes.some((node) => node.status === 'skipped'), false);
  assert.equal(result.nodes.find((node) => node.nodeId === 'step-3').output.channel, '#engineering');
  assert.equal(result.nodes.find((node) => node.nodeId === 'step-4').output.issueKey, 'MOCK-1');
});

test('non-matching payload skips both actions and still succeeds', () => {
  const result = executeGraph(createDefaultWorkflowGraph(), ALTERNATE_TRIGGER_PAYLOAD);
  const condition = result.nodes.find((node) => node.nodeId === 'step-2');

  assert.equal(ALTERNATE_TRIGGER_PAYLOAD.deployment.environment, 'production');
  assert.equal(result.status, 'succeeded');
  assert.equal(condition.output.matched, false);
  assert.deepEqual(
    result.nodes.filter((node) => node.status === 'skipped').map((node) => node.nodeId),
    ['step-3', 'step-4']
  );
  assert.equal(result.nodes.some((node) => node.output?.handler), false);
});

test('Slack runs before Linear even when the match edges are stored in reverse', () => {
  const graph = createDefaultWorkflowGraph();
  const triggerEdge = graph.edges[0];
  const slackEdge = graph.edges[1];
  const linearEdge = graph.edges[2];
  graph.edges = [triggerEdge, linearEdge, slackEdge];

  const result = executeGraph(graph, DEFAULT_TRIGGER_PAYLOAD);
  const actions = result.nodes.filter((node) => node.output?.handler);

  assert.deepEqual(actions.map((node) => node.nodeId), ['step-3', 'step-4']);
  assert.deepEqual(actionHandlers(result), [SLACK_HANDLER, LINEAR_HANDLER]);
  assert.ok(actions[0].finishedAt <= actions[1].startedAt);
});

test('a handler failure is recorded on the node and the run, and later actions are skipped', () => {
  const result = executeGraph(createDefaultWorkflowGraph(), DEFAULT_TRIGGER_PAYLOAD, {
    [SLACK_HANDLER]: () => {
      throw new Error('Slack mock failed');
    },
  });

  const slack = result.nodes.find((node) => node.nodeId === 'step-3');
  const linear = result.nodes.find((node) => node.nodeId === 'step-4');
  assert.equal(result.status, 'failed');
  assert.equal(result.error, 'Slack mock failed');
  assert.equal(slack.status, 'failed');
  assert.equal(slack.error, 'Slack mock failed');
  assert.equal(linear.status, 'skipped');
  assert.equal(Object.hasOwn(slack, 'output'), false);
});

test('condition evaluation only reads allowlisted paths and operators', () => {
  const payload = {
    deployment: { environment: 'production', state: 'failure; process.exit(1)' },
  };
  assert.equal(
    evaluateCondition(
      { field: 'deployment.state', operator: 'equals', value: 'failure' },
      payload
    ).matched,
    false
  );
  assert.equal(
    evaluateCondition(
      { field: 'deployment.state', operator: 'notEquals', value: 'success' },
      DEFAULT_TRIGGER_PAYLOAD
    ).matched,
    true
  );
  assert.equal(
    evaluateCondition(
      { field: 'deployment.missing', operator: 'equals', value: 'failure' },
      DEFAULT_TRIGGER_PAYLOAD
    ).matched,
    false
  );

  const inherited = Object.create({ state: 'failure' });
  assert.equal(readFieldPath(inherited, 'state'), undefined);
  assert.throws(
    () => evaluateCondition(
      { field: 'constructor.prototype', operator: 'equals', value: 'failure' },
      payload
    ),
    /not allowed/
  );
  assert.throws(
    () => evaluateCondition(
      { field: 'deployment["state"]', operator: 'equals', value: 'failure' },
      payload
    ),
    /not allowed/
  );
  assert.throws(
    () => evaluateCondition(
      { field: 'deployment.state', operator: 'eval', value: 'failure' },
      payload
    ),
    /not allowed/
  );
  assert.throws(
    () => executeGraph(createDefaultWorkflowGraph(), DEFAULT_TRIGGER_PAYLOAD, {
      'shell.exec': () => 'nope',
    }),
    /allowlist/
  );
});

test('diamond convergence executes a shared action exactly once and skips unselected branches', () => {
  // Graph:
  // T -> C1 (deployment.state == failure)
  // T -> C2 (deployment.environment == production)
  // C1 --match--> A1 (Linear)
  // C1 --otherwise--> A2 (Slack)
  // C2 --match--> A1 (Linear)
  // C2 --otherwise--> A3 (Slack)
  const graph = {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Deployment Trigger',
        position: { x: 0, y: 100 },
        config: { event: 'deploy', detail: 'github' },
      },
      {
        id: 'step-2',
        type: 'condition',
        label: 'State is failure',
        position: { x: 200, y: 50 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failure' },
      },
      {
        id: 'step-3',
        type: 'condition',
        label: 'Env is production',
        position: { x: 200, y: 150 },
        config: { field: 'deployment.environment', operator: 'equals', value: 'production' },
      },
      {
        id: 'step-4',
        type: 'action',
        label: 'Create Linear incident',
        position: { x: 450, y: 100 },
        config: { handler: LINEAR_HANDLER, title: 'Deploy incident' },
      },
      {
        id: 'step-5',
        type: 'action',
        label: 'Slack state notice',
        position: { x: 450, y: 0 },
        config: { handler: SLACK_HANDLER, channel: '#state-notice' },
      },
      {
        id: 'step-6',
        type: 'action',
        label: 'Slack env notice',
        position: { x: 450, y: 200 },
        config: { handler: SLACK_HANDLER, channel: '#env-notice' },
      },
    ],
    edges: [
      { id: 'e-1-2', source: 'step-1', target: 'step-2' },
      { id: 'e-1-3', source: 'step-1', target: 'step-3' },
      { id: 'e-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match' },
      { id: 'e-2-5-otherwise', source: 'step-2', target: 'step-5', sourceHandle: 'otherwise' },
      { id: 'e-3-4-match', source: 'step-3', target: 'step-4', sourceHandle: 'match' },
      { id: 'e-3-6-otherwise', source: 'step-3', target: 'step-6', sourceHandle: 'otherwise' },
    ],
  };

  let linearExecutions = 0;
  const overrides = {
    [LINEAR_HANDLER]: (config) => {
      linearExecutions += 1;
      return { handler: LINEAR_HANDLER, issueKey: 'MOCK-CONV', created: true, title: config.title };
    },
  };

  // Both C1 and C2 match -> Both paths lead to step-4 (Linear incident)
  const result = executeGraph(graph, DEFAULT_TRIGGER_PAYLOAD, overrides);
  assert.equal(result.status, 'succeeded');
  assert.equal(linearExecutions, 1);

  const linearNodeOccurrences = result.nodes.filter((node) => node.nodeId === 'step-4');
  assert.equal(linearNodeOccurrences.length, 1);
  assert.equal(linearNodeOccurrences[0].status, 'succeeded');
  assert.equal(linearNodeOccurrences[0].output.issueKey, 'MOCK-CONV');

  // Both otherwise branches (step-5 and step-6) must be recorded as skipped
  const skippedNodes = result.nodes.filter((node) => node.status === 'skipped');
  assert.deepEqual(
    skippedNodes.map((node) => node.nodeId).sort(),
    ['step-5', 'step-6']
  );
});

test('convergence through otherwise branch executes the shared target and skips inactive branch nodes', () => {
  // Graph:
  // T -> C1 (deployment.state == failure)
  // C1 --match--> A1 (Slack #alerts)
  // C1 --otherwise--> C2 (deployment.environment == staging)
  // C2 --match--> A2 (Linear issue)
  // C2 --otherwise--> A1 (Slack #alerts)
  const graph = {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Deployment Trigger',
        position: { x: 0, y: 100 },
        config: { event: 'deploy' },
      },
      {
        id: 'step-2',
        type: 'condition',
        label: 'Check failure',
        position: { x: 200, y: 100 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failure' },
      },
      {
        id: 'step-3',
        type: 'condition',
        label: 'Check staging',
        position: { x: 400, y: 150 },
        config: { field: 'deployment.environment', operator: 'equals', value: 'staging' },
      },
      {
        id: 'step-4',
        type: 'action',
        label: 'Alert Slack',
        position: { x: 650, y: 50 },
        config: { handler: SLACK_HANDLER, channel: '#alerts' },
      },
      {
        id: 'step-5',
        type: 'action',
        label: 'Log staging issue',
        position: { x: 650, y: 200 },
        config: { handler: LINEAR_HANDLER, title: 'Staging deploy issue' },
      },
    ],
    edges: [
      { id: 'e-1-2', source: 'step-1', target: 'step-2' },
      { id: 'e-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match' },
      { id: 'e-2-3-otherwise', source: 'step-2', target: 'step-3', sourceHandle: 'otherwise' },
      { id: 'e-3-5-match', source: 'step-3', target: 'step-5', sourceHandle: 'match' },
      { id: 'e-3-4-otherwise', source: 'step-3', target: 'step-4', sourceHandle: 'otherwise' },
    ],
  };

  let slackCalls = 0;
  let linearCalls = 0;
  const overrides = {
    [SLACK_HANDLER]: (config) => {
      slackCalls += 1;
      return { handler: SLACK_HANDLER, channel: config.channel, delivered: true };
    },
    [LINEAR_HANDLER]: (config) => {
      linearCalls += 1;
      return { handler: LINEAR_HANDLER, title: config.title, created: true };
    },
  };

  // Case A: state = 'success', environment = 'production'
  // C1 evaluates to 'otherwise' -> goes to C2
  // C2 evaluates to 'otherwise' -> converges on step-4 (Slack)
  // step-5 (Linear, exclusive to C2 match) must be skipped and never executed
  const payload = {
    deployment: {
      environment: 'production',
      state: 'success',
    },
  };

  const result = executeGraph(graph, payload, overrides);
  assert.equal(result.status, 'succeeded');
  assert.equal(slackCalls, 1);
  assert.equal(linearCalls, 0);

  const executedNodeIds = result.nodes.filter((n) => n.status === 'succeeded').map((n) => n.nodeId);
  assert.deepEqual(executedNodeIds, ['step-1', 'step-2', 'step-3', 'step-4']);

  const skipped = result.nodes.find((n) => n.nodeId === 'step-5');
  assert.equal(skipped.status, 'skipped');
  assert.equal(Object.hasOwn(skipped, 'output'), false);

  // Case B: state = 'success', environment = 'staging'
  // C1 evaluates to 'otherwise' -> goes to C2
  // C2 evaluates to 'match' -> goes to step-5 (Linear)
  // step-4 (Slack) is not reached and must be recorded as skipped
  slackCalls = 0;
  linearCalls = 0;
  const stagingPayload = {
    deployment: {
      environment: 'staging',
      state: 'success',
    },
  };

  const stagingResult = executeGraph(graph, stagingPayload, overrides);
  assert.equal(stagingResult.status, 'succeeded');
  assert.equal(slackCalls, 0);
  assert.equal(linearCalls, 1);

  const stagingExecutedIds = stagingResult.nodes.filter((n) => n.status === 'succeeded').map((n) => n.nodeId);
  assert.deepEqual(stagingExecutedIds, ['step-1', 'step-2', 'step-3', 'step-5']);

  const stagingSkipped = stagingResult.nodes.find((n) => n.nodeId === 'step-4');
  assert.equal(stagingSkipped.status, 'skipped');
});

test('dynamic data passing resolves trigger input and previous node outputs in action configurations', () => {
  // Graph:
  // step-1 (Trigger) -> step-2 (Condition: state == failure)
  // step-2 --match--> step-3 (Linear: title with trigger reference)
  // step-2 --match--> step-4 (Slack: detail referencing both trigger and step-3 Linear issueKey)
  // Note: Slack runs before Linear by handler rank, so let's wire Linear first via intermediate condition or custom order
  // To ensure step-3 finishes before step-4, we can chain step-2 -> step-3 (Linear) if Linear had outgoing edges,
  // but actions cannot have outgoing edges!
  // Instead, Slack runs before Linear. So Slack can reference step-2 (Condition) and trigger input,
  // and Linear can reference step-2 (Condition), step-3 (Slack), and trigger input!
  const graph = {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Deployment Trigger',
        position: { x: 0, y: 100 },
        config: { event: 'github.deployment' },
      },
      {
        id: 'step-2',
        type: 'condition',
        label: 'Production failure?',
        position: { x: 200, y: 100 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failure' },
      },
      {
        id: 'step-3',
        type: 'action',
        label: 'Slack notification',
        position: { x: 450, y: 50 },
        config: {
          handler: SLACK_HANDLER,
          channel: '#{{trigger.deployment.service}}-alerts',
          detail: 'Incident on {{trigger.deployment.environment}} (state: {{steps.step-2.actual}})',
        },
      },
      {
        id: 'step-4',
        type: 'action',
        label: 'Linear issue',
        position: { x: 450, y: 150 },
        config: {
          handler: LINEAR_HANDLER,
          title: 'Issue for {{trigger.deployment.service}}: {{steps.step-2.actual}}',
          detail: 'Reported to {{steps.step-3.channel}} with delivered={{steps.step-3.delivered}} (missing: {{steps.step-99.field}})',
        },
      },
    ],
    edges: [
      { id: 'e-1-2', source: 'step-1', target: 'step-2' },
      { id: 'e-2-3-match', source: 'step-2', target: 'step-3', sourceHandle: 'match' },
      { id: 'e-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match' },
    ],
  };

  const payload = {
    deployment: {
      environment: 'production',
      state: 'failure',
      service: 'storefront',
    },
  };

  const result = executeGraph(graph, payload);
  assert.equal(result.status, 'succeeded');

  // Verify Slack (step-3)
  const slack = result.nodes.find((n) => n.nodeId === 'step-3');
  assert.equal(slack.status, 'succeeded');
  assert.equal(slack.output.channel, '#storefront-alerts');
  assert.equal(slack.output.message, 'Incident on production (state: failure)');

  // Verify Linear (step-4) which ran after Slack and referenced trigger, step-2 condition, and step-3 Slack output
  const linear = result.nodes.find((n) => n.nodeId === 'step-4');
  assert.equal(linear.status, 'succeeded');
  assert.equal(linear.output.title, 'Issue for storefront: failure');
  assert.equal(
    linear.output.detail,
    'Reported to #storefront-alerts with delivered=true (missing: )'
  );
});

test('dynamic placeholders resolve safely to empty strings when referencing skipped nodes or missing fields', () => {
  // Graph:
  // step-1 -> step-2 (Condition: state == failure)
  // step-2 --otherwise--> step-3 (Slack on unselected branch)
  // step-2 --match--> step-4 (Linear: references skipped step-3 and missing fields)
  const graph = {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Deployment Trigger',
        position: { x: 0, y: 100 },
        config: { event: 'github.deployment' },
      },
      {
        id: 'step-2',
        type: 'condition',
        label: 'Production failure?',
        position: { x: 200, y: 100 },
        config: { field: 'deployment.state', operator: 'equals', value: 'failure' },
      },
      {
        id: 'step-3',
        type: 'action',
        label: 'Slack on otherwise',
        position: { x: 450, y: 50 },
        config: { handler: SLACK_HANDLER, channel: '#never-called', detail: 'secret value' },
      },
      {
        id: 'step-4',
        type: 'action',
        label: 'Linear issue',
        position: { x: 450, y: 150 },
        config: {
          handler: LINEAR_HANDLER,
          title: 'Static Title Unchanged',
          detail: 'Skipped output: [{{steps.step-3.channel}}] Nonexistent: [{{trigger.nonexistent}}] Prototype: [{{constructor.prototype}}]',
        },
      },
    ],
    edges: [
      { id: 'e-1-2', source: 'step-1', target: 'step-2' },
      { id: 'e-2-4-match', source: 'step-2', target: 'step-4', sourceHandle: 'match' },
      { id: 'e-2-3-otherwise', source: 'step-2', target: 'step-3', sourceHandle: 'otherwise' },
    ],
  };

  const payload = {
    deployment: {
      environment: 'production',
      state: 'failure',
    },
  };

  const result = executeGraph(graph, payload);
  assert.equal(result.status, 'succeeded');

  const step3 = result.nodes.find((n) => n.nodeId === 'step-3');
  assert.equal(step3.status, 'skipped');

  const step4 = result.nodes.find((n) => n.nodeId === 'step-4');
  assert.equal(step4.status, 'succeeded');
  assert.equal(step4.output.title, 'Static Title Unchanged');
  assert.equal(
    step4.output.detail,
    'Skipped output: [] Nonexistent: [] Prototype: []'
  );
});

test('saved runs keep workflow execution counts and interrupted runs are closed', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    const owner = new mongoose.Types.ObjectId();
    const workflow = await Workflow.create({
      owner,
      name: 'Deployment guardian',
      executions: 894,
      lastRun: '2m ago',
      lastRunState: 'success',
      graph: createDefaultWorkflowGraph(),
    });

    const run = await executeSavedWorkflow(workflow, DEFAULT_TRIGGER_PAYLOAD);
    const reloaded = await Workflow.findById(workflow._id);
    assert.equal(run.status, 'succeeded');
    assert.equal(run.workflow.toString(), workflow._id.toString());
    assert.equal(run.workflowName, 'Deployment guardian');
    assert.equal(run.triggerInput.deployment.state, 'failure');
    assert.equal(run.nodes.length, 4);
    assert.equal(reloaded.executions, 894);
    assert.equal(reloaded.lastRun, '2m ago');
    assert.equal(reloaded.lastRunState, 'success');

    workflow.name = 'Renamed after the run';
    await workflow.save();
    const stored = await Run.findById(run._id);
    assert.equal(stored.workflowName, 'Deployment guardian');

    const stale = await Run.create({
      owner: workflow.owner,
      workflow: workflow._id,
      workflowName: workflow.name,
      status: 'running',
      startedAt: new Date(),
      triggerInput: DEFAULT_TRIGGER_PAYLOAD,
      nodes: [{
        nodeId: 'step-1',
        label: 'Deployment status',
        status: 'running',
        startedAt: new Date(),
      }],
    });
    const recoveryTime = new Date(Date.now() + STALE_RUN_THRESHOLD_MS + 1);
    const interrupted = await interruptStaleRuns(recoveryTime);
    const closed = await Run.findById(stale._id);
    assert.equal(interrupted, 1);
    assert.equal(closed.status, 'interrupted');
    assert.equal(closed.error, 'Run was interrupted because the server stopped before it finished.');
    assert.equal(closed.finishedAt.toISOString(), recoveryTime.toISOString());
    assert.equal(closed.nodes[0].status, 'failed');
    assert.match(closed.nodes[0].error, /interrupted/);

    const legacy = createDefaultWorkflowGraph();
    legacy.nodes[1].config = {
      field: 'deployment.environment',
      operator: 'equals',
      value: 'production',
    };
    const untouched = await Workflow.create({
      owner,
      name: 'Untouched legacy graph',
      executions: 42,
      graph: legacy,
    });
    const preservedUpdatedAt = new Date('2026-01-01T00:00:00.000Z');
    await Workflow.updateOne(
      { _id: untouched._id },
      { $set: { updatedAt: preservedUpdatedAt } },
      { timestamps: false }
    );
    const customized = await Workflow.create({
      owner,
      name: 'Customized legacy graph',
      executions: 7,
      graph: {
        ...createDefaultWorkflowGraph(),
        nodes: createDefaultWorkflowGraph().nodes.map((node) => (
          node.id === 'step-2'
            ? {
              ...node,
              config: {
                field: 'deployment.environment',
                operator: 'equals',
                value: 'production',
              },
            }
            : node.id === 'step-3'
              ? { ...node, config: { ...node.config, channel: '#ops' } }
              : node
        )),
      },
    });

    const migrated = await migrateUntouchedDefaultConditions();
    const untouchedAfter = await Workflow.findById(untouched._id);
    const customizedAfter = await Workflow.findById(customized._id);
    assert.equal(migrated, 1);
    assert.deepEqual(untouchedAfter.graph.nodes[1].config, {
      field: 'deployment.state',
      operator: 'equals',
      value: 'failure',
    });
    assert.equal(untouchedAfter.executions, 42);
    assert.equal(untouchedAfter.updatedAt.toISOString(), '2026-01-01T00:00:00.000Z');
    assert.equal(customizedAfter.graph.nodes[1].config.field, 'deployment.environment');
    assert.equal(customizedAfter.graph.nodes[2].config.channel, '#ops');
    assert.equal(customizedAfter.executions, 7);
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});

test('startup recovery interrupts only stale runs and closes active node records', async () => {
  await withDatabase(async () => {
    const workflow = await Workflow.create({
      owner: new mongoose.Types.ObjectId(),
      name: 'Recovery threshold test',
      graph: createDefaultWorkflowGraph(),
    });
    const now = new Date('2026-11-30T12:00:00.000Z');
    const stale = await createRunningRun(
      workflow,
      new Date(now.getTime() - STALE_RUN_THRESHOLD_MS - 1),
      [{
        nodeId: 'step-1',
        label: 'Deployment status',
        status: 'running',
        startedAt: new Date(now.getTime() - STALE_RUN_THRESHOLD_MS - 1),
      }]
    );
    const recent = await createRunningRun(
      workflow,
      new Date(now.getTime() - STALE_RUN_THRESHOLD_MS + 1)
    );

    assert.equal(await interruptStaleRuns(now), 1);
    const interrupted = await Run.findById(stale._id);
    const untouched = await Run.findById(recent._id);
    assert.equal(interrupted.status, 'interrupted');
    assert.equal(interrupted.finishedAt.toISOString(), now.toISOString());
    assert.equal(interrupted.nodes[0].status, 'failed');
    assert.match(interrupted.nodes[0].error, /interrupted/);
    assert.equal(untouched.status, 'running');
  });
});

test('recovery excludes a run actively executing in this process', async () => {
  await withDatabase(async () => {
    const workflow = await Workflow.create({
      owner: new mongoose.Types.ObjectId(),
      name: 'Active run exclusion test',
      graph: createDefaultWorkflowGraph(),
    });
    const originalSave = Run.prototype.save;
    let releaseFinalSave;
    let finalSaveStarted;
    let didBlockFinalSave = false;
    const finalSaveGate = new Promise((resolve) => {
      releaseFinalSave = resolve;
    });
    const finalSaveStartedPromise = new Promise((resolve) => {
      finalSaveStarted = resolve;
    });

    Run.prototype.save = async function (...args) {
      if (this.status !== 'running' && !didBlockFinalSave) {
        didBlockFinalSave = true;
        finalSaveStarted();
        await finalSaveGate;
      }
      return originalSave.apply(this, args);
    };

    let execution;
    try {
      execution = executeSavedWorkflow(workflow, DEFAULT_TRIGGER_PAYLOAD);
      await finalSaveStartedPromise;
      const active = await Run.findOne({ workflow: workflow._id, status: 'running' });
      await Run.updateOne(
        { _id: active._id },
        { $set: { startedAt: new Date(Date.now() - STALE_RUN_THRESHOLD_MS - 1) } },
        { timestamps: false }
      );

      assert.equal(await interruptStaleRuns(), 0);
      releaseFinalSave();
      assert.equal((await execution).status, 'succeeded');
      assert.equal((await Run.findById(active._id)).status, 'succeeded');
    } finally {
      releaseFinalSave();
      Run.prototype.save = originalSave;
    }
  });
});

test('recovery does not overwrite a terminal status changed before its atomic update', async () => {
  await withDatabase(async () => {
    const workflow = await Workflow.create({
      owner: new mongoose.Types.ObjectId(),
      name: 'Recovery status race test',
      graph: createDefaultWorkflowGraph(),
    });
    const stale = await createRunningRun(
      workflow,
      new Date(Date.now() - STALE_RUN_THRESHOLD_MS - 1)
    );
    const originalUpdateMany = Run.updateMany;

    Run.updateMany = async function (filter, ...args) {
      await Run.updateOne({ _id: stale._id }, { $set: { status: 'succeeded' } });
      return originalUpdateMany.call(this, filter, ...args);
    };
    try {
      assert.equal(await interruptStaleRuns(), 0);
    } finally {
      Run.updateMany = originalUpdateMany;
    }

    assert.equal((await Run.findById(stale._id)).status, 'succeeded');
  });
});

test('periodic recovery logs a failed sweep, retries, and stops cleanly', async () => {
  await withDatabase(async () => {
    const workflow = await Workflow.create({
      owner: new mongoose.Types.ObjectId(),
      name: 'Periodic recovery retry test',
      graph: createDefaultWorkflowGraph(),
    });
    const stale = await createRunningRun(
      workflow,
      new Date(Date.now() - STALE_RUN_THRESHOLD_MS - 1)
    );
    const originalUpdateMany = Run.updateMany;
    const errors = [];
    let attempts = 0;
    Run.updateMany = function (...args) {
      attempts += 1;
      if (attempts === 1) {
        return Promise.reject(new Error('temporary database failure'));
      }
      return originalUpdateMany.apply(this, args);
    };

    const stopRecovery = startStaleRunRecovery({
      intervalMs: 10,
      logger: {
        info() {},
        error(message) {
          errors.push(message);
        },
      },
    });
    try {
      await waitFor(async () => (await Run.findById(stale._id)).status === 'interrupted');
      assert.equal(errors.length, 1);
      assert.match(errors[0], /temporary database failure/);
      assert.ok(attempts >= 2);

      const attemptsAtStop = attempts;
      stopRecovery();
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.equal(attempts, attemptsAtStop);
    } finally {
      stopRecovery();
      Run.updateMany = originalUpdateMany;
    }
  });
});
