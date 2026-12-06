import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { once } from 'node:events';

process.env.DEMO_MODE = 'true';
process.env.DEMO_DATABASE_NAME = `orqen_demo_workflow_delete_test_${process.pid}`;
process.env.MONGO_URI = `mongodb://localhost:27017/${process.env.DEMO_DATABASE_NAME}`;

const [{ default: app }, { default: Workflow }, { seedWorkflowsIfEmpty }] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/workflow.model.js'),
  import('../src/services/seedWorkflows.js'),
]);

async function request(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  return {
    response,
    body: await response.json(),
  };
}

test('demo mode allows deleting every workflow without visitor identity', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    await seedWorkflowsIfEmpty();
    const listed = await request(baseUrl, '/workflows');
    assert.equal(listed.response.status, 200);
    assert.equal(listed.body.workflows.length, 6);
    assert.equal(listed.body.dashboard.activeWorkflowCount, 6);
    assert.ok(listed.body.workflows.every((workflow) => !('canDelete' in workflow)));

    for (const workflow of listed.body.workflows) {
      const deleted = await request(baseUrl, `/workflows/${workflow.id}`, {
        method: 'DELETE',
      });
      assert.equal(deleted.response.status, 200, workflow.name);
      assert.equal(deleted.body.workflow.isDeleted, true, workflow.name);
    }

    const created = await request(baseUrl, '/workflows', {
      method: 'POST',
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
      { method: 'DELETE' }
    );
    assert.equal(directDelete.response.status, 200);

    const activeWorkflows = await request(baseUrl, '/workflows');
    assert.equal(activeWorkflows.response.status, 200);
    assert.equal(activeWorkflows.body.workflows.length, 0);
    assert.equal(activeWorkflows.body.dashboard.activeWorkflowCount, 0);
    assert.equal(
      await Workflow.countDocuments({ deletedAt: { $ne: null } }),
      7
    );

    const invalidId = await request(baseUrl, '/workflows/not-an-object-id', {
      method: 'DELETE',
    });
    assert.equal(invalidId.response.status, 400);
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
