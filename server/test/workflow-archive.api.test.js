import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

process.env.DEMO_MODE = 'false';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_workflow_archive_test_${process.pid}`;

const [{ default: app }, { default: Workflow }, { default: Run }] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/workflow.model.js'),
  import('../src/models/run.model.js'),
]);

async function request(baseUrl, path, options) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json();
  return { response, body };
}

test('workflow archive hides workflows, rejects new mutations, and preserves run history', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  try {
    const created = await request(baseUrl, '/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Archive lifecycle test' }),
    });
    assert.equal(created.response.status, 201);
    const workflowId = created.body.workflow.id;

    const runCreated = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(runCreated.response.status, 201);
    const originalRun = runCreated.body.run;

    const archived = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'DELETE',
    });
    assert.equal(archived.response.status, 200);
    assert.equal(archived.body.workflow.id, workflowId);
    assert.equal(archived.body.workflow.isArchived, true);
    assert.ok(archived.body.workflow.archivedAt);

    const workflowList = await request(baseUrl, '/workflows');
    assert.equal(workflowList.response.status, 200);
    assert.equal(
      workflowList.body.workflows.some((workflow) => workflow.id === workflowId),
      false
    );

    const archivedWorkflow = await request(baseUrl, `/workflows/${workflowId}`);
    assert.equal(archivedWorkflow.response.status, 200);
    assert.equal(archivedWorkflow.body.workflow.isArchived, true);

    const update = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Should not update' }),
    });
    assert.equal(update.response.status, 410);
    assert.match(update.body.message, /archived/i);

    const graphSave = await request(baseUrl, `/workflows/${workflowId}/graph`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(createDefaultWorkflowGraph()),
    });
    assert.equal(graphSave.response.status, 410);
    assert.match(graphSave.body.message, /archived/i);

    const graphLoad = await request(baseUrl, `/workflows/${workflowId}/graph`);
    assert.equal(graphLoad.response.status, 410);

    const rejectedRun = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(rejectedRun.response.status, 410);
    assert.match(rejectedRun.body.message, /archived/i);

    const historicalRun = await request(baseUrl, `/runs/${originalRun.id}`);
    assert.equal(historicalRun.response.status, 200);
    assert.equal(historicalRun.body.run.id, originalRun.id);
    assert.equal(historicalRun.body.run.workflowId, workflowId);
    assert.deepEqual(historicalRun.body.run.nodes, originalRun.nodes);

    const listedRuns = await request(baseUrl, `/runs?workflowId=${workflowId}`);
    assert.equal(listedRuns.response.status, 200);
    assert.equal(listedRuns.body.runs.length, 1);
    assert.equal(listedRuns.body.runs[0].id, originalRun.id);

    const archivedRecord = await Workflow.findById(workflowId);
    const preservedRunRecord = await Run.findById(originalRun.id);
    assert.ok(archivedRecord);
    assert.ok(preservedRunRecord);

    await Workflow.collection.insertOne({
      name: 'Legacy workflow without archive marker',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const workflowsIncludingLegacy = await request(baseUrl, '/workflows');
    assert.ok(
      workflowsIncludingLegacy.body.workflows.some(
        (workflow) => workflow.name === 'Legacy workflow without archive marker'
      )
    );
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
