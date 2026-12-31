import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_graph_test_${process.pid}`;

const [{ default: app }, { default: Workflow }, { ensureWorkflowGraphs }] = await Promise.all([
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
  const body = await response.json();
  return { response, body, cookie: extractCookie(response) };
}

test('workflow graph API saves and reloads independent workflow graphs', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const workflowIds = [];

  try {
    const signup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Graph Tester',
        email: 'graph-tester@example.com',
        password: 'GraphPassword123!',
      }),
    });
    assert.equal(signup.response.status, 201);
    const cookie = signup.cookie;

    for (const name of ['Graph persistence test one', 'Graph persistence test two']) {
      const { response, body } = await request(baseUrl, '/workflows', {
        method: 'POST',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      assert.equal(response.status, 201);
      workflowIds.push(body.workflow.id);
      assert.ok(body.workflow.id);
      assert.equal(Object.hasOwn(body.workflow, '_id'), false);
    }

    const graphOne = createDefaultWorkflowGraph();
    graphOne.nodes[0].config.detail = 'first workflow trigger';
    const graphTwo = structuredClone(graphOne);
    graphTwo.nodes[0].config.detail = 'second workflow trigger';

    for (const [id, graph] of [[workflowIds[0], graphOne], [workflowIds[1], graphTwo]]) {
      const saved = await request(baseUrl, `/workflows/${id}/graph`, {
        method: 'PUT',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(graph),
      });
      assert.equal(saved.response.status, 200);
      assert.deepEqual(saved.body.graph.nodes[0].config, graph.nodes[0].config);
      assert.equal(saved.body.steps, graph.nodes.length);

      const loaded = await request(baseUrl, `/workflows/${id}/graph`, { cookie });
      assert.equal(loaded.response.status, 200);
      assert.deepEqual(loaded.body.graph, graph);
    }

    const resizedGraph = structuredClone(graphOne);
    resizedGraph.nodes.pop();
    resizedGraph.edges = resizedGraph.edges.filter((edge) => edge.target !== 'step-4');
    const resizedSave = await request(baseUrl, `/workflows/${workflowIds[0]}/graph`, {
      method: 'PUT',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(resizedGraph),
    });
    assert.equal(resizedSave.response.status, 200);
    assert.equal(resizedSave.body.steps, 3);
    const reloadedRecord = await Workflow.findById(workflowIds[0]);
    assert.equal(reloadedRecord.steps, 3);

    assert.notDeepEqual(graphOne, graphTwo);
    const graphTemplate = structuredClone(graphOne);
    graphTemplate.nodes[0].config.detail = 'persisted graph template input';
    const createdFromTemplate = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Graph template creation test',
        description: 'Created with a validated graph',
        steps: graphTemplate.nodes.length,
        graph: graphTemplate,
      }),
    });
    assert.equal(createdFromTemplate.response.status, 201);
    const templateWorkflowId = createdFromTemplate.body.workflow.id;
    workflowIds.push(templateWorkflowId);
    const persistedTemplateGraph = await request(
      baseUrl,
      `/workflows/${templateWorkflowId}/graph`,
      { cookie }
    );
    assert.equal(persistedTemplateGraph.response.status, 200);
    assert.deepEqual(persistedTemplateGraph.body.graph, graphTemplate);

    const workflowCountBeforeInvalidTemplate = await Workflow.countDocuments();
    const invalidTemplateGraph = structuredClone(graphTemplate);
    invalidTemplateGraph.nodes[1].config.operator = 'eval';
    const invalidTemplate = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Invalid graph template creation test',
        graph: invalidTemplateGraph,
      }),
    });
    assert.equal(invalidTemplate.response.status, 400);
    assert.match(invalidTemplate.body.message, /operator must be equals or notEquals/);
    assert.equal(await Workflow.countDocuments(), workflowCountBeforeInvalidTemplate);

    const invalidGraph = structuredClone(graphOne);
    invalidGraph.nodes[1].config.operator = 'eval';
    const invalidSave = await request(baseUrl, `/workflows/${workflowIds[0]}/graph`, {
      method: 'PUT',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invalidGraph),
    });
    assert.equal(invalidSave.response.status, 400);

    const invalidFieldPathGraph = structuredClone(graphOne);
    invalidFieldPathGraph.nodes[1].config.field = 'deployment..status';
    const invalidFieldPathSave = await request(
      baseUrl,
      `/workflows/${workflowIds[0]}/graph`,
      {
        method: 'PUT',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(invalidFieldPathGraph),
      }
    );
    assert.equal(invalidFieldPathSave.response.status, 400);
    assert.match(invalidFieldPathSave.body.message, /safe dotted field path/);

    const duplicateConnectionGraph = structuredClone(graphOne);
    duplicateConnectionGraph.edges.push({
      ...duplicateConnectionGraph.edges[1],
      id: 'edge-duplicate-connection',
    });
    const duplicateConnectionSave = await request(
      baseUrl,
      `/workflows/${workflowIds[0]}/graph`,
      {
        method: 'PUT',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(duplicateConnectionGraph),
      }
    );
    assert.equal(duplicateConnectionSave.response.status, 400);
    assert.match(duplicateConnectionSave.body.message, /duplicate workflow connections/);

    const invalidId = await request(baseUrl, '/workflows/not-an-object-id/graph', { cookie });
    assert.equal(invalidId.response.status, 400);
    const missingWorkflow = await request(
      baseUrl,
      '/workflows/000000000000000000000000/graph',
      { cookie }
    );
    assert.equal(missingWorkflow.response.status, 404);

    await Workflow.collection.insertOne({
      name: 'Legacy workflow without graph',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await ensureWorkflowGraphs();
    const migrated = await Workflow.findOne({ name: 'Legacy workflow without graph' });
    assert.equal(migrated.graph.nodes.length, 4);
    assert.equal(migrated.graph.edges.length, 3);
  } finally {
    await Workflow.deleteMany({
      _id: { $in: workflowIds.map((id) => new mongoose.Types.ObjectId(id)) },
    });
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
