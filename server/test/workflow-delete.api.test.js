import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_workflow_delete_test_${process.pid}`;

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

test('workflow deletion hides workflows, rejects new mutations, and preserves run history', async () => {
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
        name: 'Delete Tester',
        email: 'delete-tester@example.com',
        password: 'DeletePassword123!',
      }),
    });
    assert.equal(signup.response.status, 201);
    const cookie = signup.cookie;
    const ownerId = new mongoose.Types.ObjectId(signup.body.user.id);

    const created = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Delete lifecycle test' }),
    });
    assert.equal(created.response.status, 201);
    const workflowId = created.body.workflow.id;

    const runCreated = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(runCreated.response.status, 201);
    const originalRun = runCreated.body.run;

    const deleted = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'DELETE',
      cookie,
    });
    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.body.message, 'Workflow deleted');
    assert.equal(deleted.body.workflow.id, workflowId);
    assert.equal(deleted.body.workflow.isDeleted, true);
    assert.ok(deleted.body.workflow.deletedAt);
    assert.equal(deleted.body.workflow.isArchived, undefined);

    const repeatedDelete = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'DELETE',
      cookie,
    });
    assert.equal(repeatedDelete.response.status, 410);
    assert.match(repeatedDelete.body.message, /deleted/i);

    const workflowList = await request(baseUrl, '/workflows', { cookie });
    assert.equal(workflowList.response.status, 200);
    assert.equal(
      workflowList.body.workflows.some((workflow) => workflow.id === workflowId),
      false
    );

    const deletedWorkflow = await request(baseUrl, `/workflows/${workflowId}`, { cookie });
    assert.equal(deletedWorkflow.response.status, 200);
    assert.equal(deletedWorkflow.body.workflow.isDeleted, true);

    const update = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'PUT',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Should not update' }),
    });
    assert.equal(update.response.status, 410);
    assert.match(update.body.message, /deleted/i);

    const graphSave = await request(baseUrl, `/workflows/${workflowId}/graph`, {
      method: 'PUT',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createDefaultWorkflowGraph()),
    });
    assert.equal(graphSave.response.status, 410);
    assert.match(graphSave.body.message, /deleted/i);

    const graphLoad = await request(baseUrl, `/workflows/${workflowId}/graph`, { cookie });
    assert.equal(graphLoad.response.status, 410);

    const rejectedRun = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(rejectedRun.response.status, 410);
    assert.match(rejectedRun.body.message, /deleted/i);

    const historicalRun = await request(baseUrl, `/runs/${originalRun.id}`, { cookie });
    assert.equal(historicalRun.response.status, 200);
    assert.equal(historicalRun.body.run.id, originalRun.id);
    assert.equal(historicalRun.body.run.workflowId, workflowId);
    assert.deepEqual(historicalRun.body.run.nodes, originalRun.nodes);

    const listedRuns = await request(baseUrl, `/runs?workflowId=${workflowId}`, { cookie });
    assert.equal(listedRuns.response.status, 200);
    assert.equal(listedRuns.body.runs.length, 1);
    assert.equal(listedRuns.body.runs[0].id, originalRun.id);

    const deletedRecord = await Workflow.findById(workflowId);
    const preservedRunRecord = await Run.findById(originalRun.id);
    assert.ok(deletedRecord);
    assert.ok(deletedRecord.deletedAt);
    assert.ok(preservedRunRecord);
    assert.equal(preservedRunRecord.workflow.toString(), deletedRecord._id.toString());

    await Workflow.collection.insertOne({
      owner: ownerId,
      name: 'Legacy workflow without deletion marker',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const workflowsIncludingLegacy = await request(baseUrl, '/workflows', { cookie });
    assert.ok(
      workflowsIncludingLegacy.body.workflows.some(
        (workflow) => workflow.name === 'Legacy workflow without deletion marker'
      )
    );
    await Workflow.collection.insertOne({
      owner: ownerId,
      name: 'Legacy archived workflow',
      archivedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const workflowsWithoutLegacyArchive = await request(baseUrl, '/workflows', { cookie });
    assert.equal(
      workflowsWithoutLegacyArchive.body.workflows.some(
        (workflow) => workflow.name === 'Legacy archived workflow'
      ),
      false
    );
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
