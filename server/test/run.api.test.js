import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_run_api_test_${process.pid}`;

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

test('Run API: lifecycle, execution, filtering, validation, and execution-count preservation', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const createdWorkflowIds = [];

  try {
    const signup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Run Tester',
        email: 'run-tester@example.com',
        password: 'RunPassword123!',
      }),
    });
    assert.equal(signup.response.status, 201);
    const cookie = signup.cookie;
    const ownerId = new mongoose.Types.ObjectId(signup.body.user.id);

    // 1. Create a test workflow with default graph
    const createRes = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Guardian Test Workflow',
        description: 'Workflow for Run API validation',
        executions: 42,
      }),
    });
    assert.equal(createRes.response.status, 201);
    const workflowId = createRes.body.workflow.id;
    createdWorkflowIds.push(workflowId);
    assert.equal(createRes.body.workflow.executions, 42);

    // 2. Start a run with default trigger input
    const defaultRunRes = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(defaultRunRes.response.status, 201);
    assert.equal(defaultRunRes.body.success, true);

    const defaultRun = defaultRunRes.body.run;
    assert.ok(defaultRun.id);
    assert.equal(defaultRun.workflowId, workflowId);
    assert.equal(defaultRun.workflowName, 'Guardian Test Workflow');
    assert.equal(defaultRun.status, 'succeeded');
    assert.equal(defaultRun.nodes.length, 4);

    // Verify Slack node executed before Linear node
    const slackIndex = defaultRun.nodes.findIndex((n) => n.nodeId === 'step-3');
    const linearIndex = defaultRun.nodes.findIndex((n) => n.nodeId === 'step-4');
    assert.ok(slackIndex !== -1 && linearIndex !== -1);
    assert.ok(slackIndex < linearIndex);
    assert.equal(defaultRun.nodes[slackIndex].status, 'succeeded');
    assert.equal(defaultRun.nodes[linearIndex].status, 'succeeded');
    assert.equal(defaultRun.nodes[slackIndex].output.channel, '#engineering');
    assert.equal(defaultRun.nodes[linearIndex].output.created, true);
    assert.equal(defaultRun.nodes[linearIndex].output.issueKey, 'MOCK-1');

    // 3. Start a second run with custom non-matching input (state == 'success')
    const nonMatchRes = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        triggerInput: {
          deployment: {
            environment: 'production',
            state: 'success',
            service: 'storefront',
          },
        },
      }),
    });
    assert.equal(nonMatchRes.response.status, 201);
    const nonMatchRun = nonMatchRes.body.run;
    assert.equal(nonMatchRun.status, 'succeeded');
    const skippedSlack = nonMatchRun.nodes.find((n) => n.nodeId === 'step-3');
    const skippedLinear = nonMatchRun.nodes.find((n) => n.nodeId === 'step-4');
    assert.equal(skippedSlack.status, 'skipped');
    assert.equal(skippedLinear.status, 'skipped');

    // 4. Confirm persisted Workflow counters stay untouched while GET /workflows/:id returns live runSummary
    const storedWorkflow = await Workflow.findById(workflowId);
    assert.equal(storedWorkflow.executions, 42);
    const workflowCheck = await request(baseUrl, `/workflows/${workflowId}`, { cookie });
    assert.equal(workflowCheck.response.status, 200);
    assert.equal(workflowCheck.body.workflow.executions, 2);
    assert.equal(workflowCheck.body.workflow.lastRunState, 'succeeded');
    assert.equal(workflowCheck.body.workflow.lastRun, nonMatchRun.startedAt);

    // 5. Test invalid and missing workflow IDs on start run
    const invalidWfRes = await request(baseUrl, '/workflows/not-a-valid-id/runs', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(invalidWfRes.response.status, 400);
    assert.equal(invalidWfRes.body.success, false);

    const missingWfRes = await request(baseUrl, '/workflows/000000000000000000000000/runs', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(missingWfRes.response.status, 404);
    assert.equal(missingWfRes.body.success, false);

    const invalidInputRes = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ triggerInput: 'not-an-object' }),
    });
    assert.equal(invalidInputRes.response.status, 400);

    // 6. Retrieve run details (GET /api/runs/:id)
    const getRunRes = await request(baseUrl, `/runs/${defaultRun.id}`, { cookie });
    assert.equal(getRunRes.response.status, 200);
    assert.equal(getRunRes.body.success, true);
    assert.equal(getRunRes.body.run.id, defaultRun.id);
    assert.equal(getRunRes.body.run.workflowId, workflowId);
    assert.equal(getRunRes.body.run.status, 'succeeded');
    assert.equal(getRunRes.body.run.nodes.length, 4);
    assert.deepEqual(getRunRes.body.run.triggerInput, defaultRun.triggerInput);

    // 7. Invalid and missing run IDs
    const invalidRunRes = await request(baseUrl, '/runs/not-valid-id', { cookie });
    assert.equal(invalidRunRes.response.status, 400);
    assert.equal(invalidRunRes.body.success, false);

    const missingRunRes = await request(baseUrl, '/runs/000000000000000000000000', { cookie });
    assert.equal(missingRunRes.response.status, 404);
    assert.equal(missingRunRes.body.success, false);

    // 8. Create a second workflow and another run to verify filtering
    const createRes2 = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Second Workflow' }),
    });
    assert.equal(createRes2.response.status, 201);
    const workflowId2 = createRes2.body.workflow.id;
    createdWorkflowIds.push(workflowId2);

    const wf2RunRes = await request(baseUrl, `/workflows/${workflowId2}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(wf2RunRes.response.status, 201);
    const wf2Run = wf2RunRes.body.run;

    // 9. List runs in descending start-time order (GET /api/runs)
    const listRes = await request(baseUrl, '/runs', { cookie });
    assert.equal(listRes.response.status, 200);
    assert.equal(listRes.body.success, true);
    assert.ok(Array.isArray(listRes.body.runs));
    assert.ok(listRes.body.runs.length >= 3);

    // Verify descending order
    for (let i = 0; i < listRes.body.runs.length - 1; i++) {
      const current = new Date(listRes.body.runs[i].startedAt).getTime();
      const next = new Date(listRes.body.runs[i + 1].startedAt).getTime();
      assert.ok(current >= next);
    }

    // Verify summaries: must NOT include full nodes array, but should include nodeCount
    for (const run of listRes.body.runs) {
      assert.equal(run.nodes, undefined);
      assert.equal(typeof run.nodeCount, 'number');
    }

    // 10. Filter by workflowId
    const filteredWf1 = await request(baseUrl, `/runs?workflowId=${workflowId}`, { cookie });
    assert.equal(filteredWf1.response.status, 200);
    assert.equal(filteredWf1.body.runs.length, 2);
    assert.ok(filteredWf1.body.runs.every((r) => r.workflowId === workflowId));

    const filteredWf2 = await request(baseUrl, `/runs?workflowId=${workflowId2}`, { cookie });
    assert.equal(filteredWf2.response.status, 200);
    assert.equal(filteredWf2.body.runs.length, 1);
    assert.equal(filteredWf2.body.runs[0].id, wf2Run.id);

    const invalidWfFilter = await request(baseUrl, '/runs?workflowId=bad-id', { cookie });
    assert.equal(invalidWfFilter.response.status, 400);

    // 11. Limit validation and maximum limit
    const limitRes = await request(baseUrl, '/runs?limit=1', { cookie });
    assert.equal(limitRes.response.status, 200);
    assert.equal(limitRes.body.runs.length, 1);

    const zeroLimitRes = await request(baseUrl, '/runs?limit=0', { cookie });
    assert.equal(zeroLimitRes.response.status, 400);

    const negativeLimitRes = await request(baseUrl, '/runs?limit=-5', { cookie });
    assert.equal(negativeLimitRes.response.status, 400);

    const exceedLimitRes = await request(baseUrl, '/runs?limit=101', { cookie });
    assert.equal(exceedLimitRes.response.status, 400);

    const failedRunStartedAt = new Date(Date.now() + 1000);
    await Run.create({
      owner: ownerId,
      workflow: workflowId,
      workflowName: 'Guardian Test Workflow',
      status: 'failed',
      startedAt: failedRunStartedAt,
      finishedAt: new Date(failedRunStartedAt.getTime() + 100),
      triggerInput: {},
      nodes: [],
      error: 'Test failure summary',
    });
    const workflowListRes = await request(baseUrl, '/workflows', { cookie });
    assert.equal(workflowListRes.response.status, 200);
    const workflowSummary = workflowListRes.body.workflows.find((workflow) => workflow.id === workflowId);
    const secondWorkflowSummary = workflowListRes.body.workflows.find((workflow) => workflow.id === workflowId2);
    assert.equal(workflowSummary.executions, 3);
    assert.equal(workflowSummary.lastRunState, 'failed');
    assert.equal(workflowSummary.lastRun, failedRunStartedAt.toISOString());
    assert.equal(secondWorkflowSummary.executions, 1);
    assert.equal(secondWorkflowSummary.lastRunState, 'succeeded');
  } finally {
    if (createdWorkflowIds.length > 0) {
      await Workflow.deleteMany({
        _id: { $in: createdWorkflowIds.map((id) => new mongoose.Types.ObjectId(id)) },
      });
      await Run.deleteMany({
        workflow: { $in: createdWorkflowIds.map((id) => new mongoose.Types.ObjectId(id)) },
      });
    }
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
