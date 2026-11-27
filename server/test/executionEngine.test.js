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

test('saved runs keep workflow execution counts and interrupted runs are closed', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  try {
    const workflow = await Workflow.create({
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
    const interrupted = await interruptStaleRuns(new Date('2026-11-27T00:00:00.000Z'));
    const closed = await Run.findById(stale._id);
    assert.equal(interrupted, 1);
    assert.equal(closed.status, 'interrupted');
    assert.equal(closed.error, 'Run was interrupted because the server stopped before it finished.');
    assert.equal(closed.finishedAt.toISOString(), '2026-11-27T00:00:00.000Z');
    assert.equal(closed.nodes[0].status, 'failed');
    assert.match(closed.nodes[0].error, /interrupted/);

    const legacy = createDefaultWorkflowGraph();
    legacy.nodes[1].config = {
      field: 'deployment.environment',
      operator: 'equals',
      value: 'production',
    };
    const untouched = await Workflow.create({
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
