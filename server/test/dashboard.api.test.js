import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_dashboard_test_${process.pid}`;

const [{ default: app }, { default: Workflow }, { default: Run }] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/workflow.model.js'),
  import('../src/models/run.model.js'),
]);

const TEST_ORIGIN = 'http://localhost:5173';

function extractCookie(response) {
  const header = response.headers.get('set-cookie');
  const match = header?.match(/(orqen_session=[^;]+)/);
  return match ? match[1] : null;
}

async function request(baseUrl, path, { cookie, headers = {}, ...options } = {}) {
  const reqHeaders = {
    Origin: TEST_ORIGIN,
    ...headers,
  };
  if (cookie) reqHeaders.Cookie = cookie;
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: reqHeaders,
  });
  const body = await response.json();
  return { response, body, cookie: extractCookie(response) };
}

function createRun(workflow, status, startedAt, finishedAt) {
  return Run.create({
    owner: workflow.owner,
    workflow: workflow._id,
    workflowName: workflow.name,
    status,
    startedAt: new Date(startedAt),
    ...(finishedAt ? { finishedAt: new Date(finishedAt) } : {}),
    triggerInput: {},
    nodes: [],
  });
}

test('workflow dashboard aggregates persisted workflow and run metrics', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  try {
    const signup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Dashboard User',
        email: 'dashboard@example.com',
        password: 'DashboardPassword123!',
      }),
    });
    assert.equal(signup.response.status, 201);
    const cookie = signup.cookie;
    const ownerId = signup.body.user.id;

    const empty = await request(baseUrl, '/workflows', { cookie });
    assert.equal(empty.response.status, 200);
    assert.equal(empty.body.dashboard.activeWorkflowCount, 0);
    assert.equal(empty.body.dashboard.totalRuns, 0);
    assert.deepEqual(empty.body.dashboard.runCounts, {
      succeeded: 0,
      failed: 0,
      interrupted: 0,
      running: 0,
    });
    assert.equal(empty.body.dashboard.averageDurationMs, null);
    assert.deepEqual(empty.body.dashboard.recentRuns, []);

    const graph = createDefaultWorkflowGraph();
    const activeWorkflow = await Workflow.create({
      owner: ownerId,
      name: 'Dashboard active workflow',
      steps: 99,
      graph,
    });
    const deletedWorkflow = await Workflow.create({
      owner: ownerId,
      name: 'Dashboard deleted workflow',
      graph,
    });
    const deleted = await request(baseUrl, `/workflows/${deletedWorkflow.id}`, {
      method: 'DELETE',
      cookie,
    });
    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.body.message, 'Workflow deleted');
    assert.ok(deleted.body.workflow.isDeleted);
    assert.equal(deleted.body.workflow.isArchived, undefined);
    assert.ok((await Workflow.findById(deletedWorkflow.id)).deletedAt);

    await Promise.all([
      createRun(activeWorkflow, 'succeeded', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z'),
      createRun(activeWorkflow, 'failed', '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:03.000Z'),
      createRun(deletedWorkflow, 'succeeded', '2026-01-03T00:00:00.000Z', '2026-01-03T00:00:05.000Z'),
      createRun(deletedWorkflow, 'failed', '2026-01-04T00:00:00.000Z'),
      createRun(deletedWorkflow, 'failed', '2026-01-05T00:00:03.000Z', '2026-01-05T00:00:02.000Z'),
      createRun(deletedWorkflow, 'interrupted', '2026-01-06T00:00:00.000Z'),
      createRun(activeWorkflow, 'running', '2026-01-07T00:00:00.000Z'),
    ]);

    const response = await request(baseUrl, '/workflows', { cookie });
    assert.equal(response.response.status, 200);
    assert.equal(response.body.workflows.length, 1);
    assert.equal(response.body.workflows[0].id, activeWorkflow.id);
    assert.equal(response.body.workflows[0].steps, graph.nodes.length);

    const { dashboard } = response.body;
    assert.equal(dashboard.activeWorkflowCount, 1);
    assert.equal(dashboard.totalRuns, 7);
    assert.deepEqual(dashboard.runCounts, {
      succeeded: 2,
      failed: 3,
      interrupted: 1,
      running: 1,
    });
    assert.equal(dashboard.averageDurationMs, 3000);
    assert.equal(response.body.workflows.some((workflow) => workflow.id === deletedWorkflow.id), false);
    assert.equal(dashboard.recentRuns.length, 5);
    assert.ok(dashboard.recentRuns.some(
      (run) => run.workflowName === deletedWorkflow.name
    ));
    assert.ok(dashboard.recentRuns.every((run, index, runs) => (
      index === 0 || new Date(runs[index - 1].startedAt) >= new Date(run.startedAt)
    )));
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
