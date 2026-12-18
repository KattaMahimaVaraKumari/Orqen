import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { once } from 'node:events';

process.env.DEMO_MODE = 'true';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.DEMO_DATABASE_NAME = `orqen_demo_workflow_delete_test_${process.pid}`;
process.env.MONGO_URI = `mongodb://localhost:27017/${process.env.DEMO_DATABASE_NAME}`;

const [{ default: app }, { default: Workflow }, { seedWorkflowsIfEmpty }] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/workflow.model.js'),
  import('../src/services/seedWorkflows.js'),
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
  return {
    response,
    body: await response.json(),
    cookie: extractCookie(response),
  };
}

test('demo mode allows deleting every workflow without visitor identity', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const signup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Demo Delete User',
        email: 'demo-delete@example.com',
        password: 'DemoDeletePassword123!',
      }),
    });
    assert.equal(signup.response.status, 201);
    const cookie = signup.cookie;

    await seedWorkflowsIfEmpty(new mongoose.Types.ObjectId(signup.body.user.id));
    const listed = await request(baseUrl, '/workflows', { cookie });
    assert.equal(listed.response.status, 200);
    assert.equal(listed.body.workflows.length, 6);
    assert.equal(listed.body.dashboard.activeWorkflowCount, 6);
    assert.ok(listed.body.workflows.every((workflow) => !('canDelete' in workflow)));

    for (const workflow of listed.body.workflows) {
      const deleted = await request(baseUrl, `/workflows/${workflow.id}`, {
        method: 'DELETE',
        cookie,
      });
      assert.equal(deleted.response.status, 200, workflow.name);
      assert.equal(deleted.body.workflow.isDeleted, true, workflow.name);
    }

    const created = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Created in shared workspace',
        visitorSession: 'client-supplied-owner',
        isSystemSample: true,
      }),
    });
    assert.equal(created.response.status, 201);
    assert.equal(created.body.workflow.canDelete, undefined);
    const createdRecord = await Workflow.findById(created.body.workflow.id);
    assert.equal(createdRecord.visitorSession, undefined);
    assert.equal(createdRecord.isSystemSample, undefined);

    const directDelete = await request(
      baseUrl,
      `/workflows/${created.body.workflow.id}`,
      { method: 'DELETE', cookie }
    );
    assert.equal(directDelete.response.status, 200);

    const activeWorkflows = await request(baseUrl, '/workflows', { cookie });
    assert.equal(activeWorkflows.response.status, 200);
    assert.equal(activeWorkflows.body.workflows.length, 0);
    assert.equal(activeWorkflows.body.dashboard.activeWorkflowCount, 0);
    assert.equal(
      await Workflow.countDocuments({ deletedAt: { $ne: null } }),
      7
    );

    const invalidId = await request(baseUrl, '/workflows/not-an-object-id', {
      method: 'DELETE',
      cookie,
    });
    assert.equal(invalidId.response.status, 400);
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
