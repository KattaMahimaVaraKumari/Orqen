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

test('startup recovery interrupts only stale runs and closes active node records', async () => {
  await withDatabase(async () => {
    const workflow = await Workflow.create({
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
