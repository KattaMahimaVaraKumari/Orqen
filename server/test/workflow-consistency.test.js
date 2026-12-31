import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkflowHandlers, EMPTY_RUN_SUMMARY } from '../src/controllers/workflow.controller.js';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

const OWNER_ID = '65f000000000000000000001';
const WORKFLOW_ID = '65f000000000000000000010';

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function twoNodeGraph() {
  return {
    nodes: [
      {
        id: 'step-1',
        type: 'trigger',
        label: 'Trigger',
        position: { x: 36, y: 190 },
        config: { event: 'Manual' },
      },
      {
        id: 'step-2',
        type: 'action',
        label: 'Notify Slack',
        position: { x: 360, y: 190 },
        config: { handler: 'mock.slack.notify', channel: '#engineering' },
      },
    ],
    edges: [{ id: 'edge-1-2', source: 'step-1', target: 'step-2' }],
  };
}

test('saveWorkflowGraph updates persisted Workflow.steps and returns steps + updatedAt', async () => {
  const captured = [];
  const graph = twoNodeGraph();
  const savedAt = new Date('2026-12-31T10:00:00.000Z');

  const handlers = createWorkflowHandlers({
    readDatabaseStatus: () => 'connected',
    WorkflowModel: {
      findOneAndUpdate(filter, update, options) {
        captured.push({ filter, update, options });
        return {
          select() {
            return Promise.resolve({
              _id: WORKFLOW_ID,
              graph: update.$set.graph,
              steps: update.$set.steps,
              updatedAt: savedAt,
            });
          },
        };
      },
    },
  });

  const res = createResponse();
  const errors = [];
  await handlers.saveWorkflowGraph(
    {
      user: { id: OWNER_ID },
      params: { id: WORKFLOW_ID },
      body: graph,
    },
    res,
    (err) => errors.push(err)
  );

  assert.deepEqual(errors, []);
  assert.equal(res.statusCode, 200);
  assert.equal(captured[0].update.$set.steps, 2);
  assert.equal(res.body.steps, 2);
  assert.equal(res.body.updatedAt.toISOString(), savedAt.toISOString());
  assert.equal(res.body.graph.nodes.length, 2);
});

test('createWorkflow synchronizes steps from supplied graph and uses EMPTY_RUN_SUMMARY by default', async () => {
  const createdDocs = [];
  const graph = twoNodeGraph();

  const handlers = createWorkflowHandlers({
    readDatabaseStatus: () => 'connected',
    reserveDemo: async () => {},
    WorkflowModel: {
      async create(doc) {
        createdDocs.push(doc);
        return {
          _id: WORKFLOW_ID,
          ...doc,
          executions: 0,
          lastRun: 'Never',
          lastRunState: 'success',
          deletedAt: null,
          archivedAt: null,
          createdAt: new Date('2026-12-31T09:00:00.000Z'),
          updatedAt: new Date('2026-12-31T09:00:00.000Z'),
        };
      },
    },
  });

  const res = createResponse();
  const errors = [];
  await handlers.createWorkflow(
    {
      user: { id: OWNER_ID },
      body: {
        name: 'Template flow',
        steps: 99,
        graph,
      },
    },
    res,
    (err) => errors.push(err)
  );

  assert.deepEqual(errors, []);
  assert.equal(res.statusCode, 201);
  assert.equal(createdDocs[0].steps, 2);
  assert.equal(res.body.workflow.steps, 2);
  assert.equal(res.body.workflow.executions, EMPTY_RUN_SUMMARY.executions);
  assert.equal(res.body.workflow.lastRun, 'Never');
  assert.equal(res.body.workflow.lastRunState, null);
});

test('getWorkflow and updateWorkflow aggregate persisted runSummary instead of returning stale defaults', async () => {
  const latestRunDate = new Date('2026-12-31T11:30:00.000Z');
  const workflowDoc = {
    _id: WORKFLOW_ID,
    owner: OWNER_ID,
    name: 'Deployment guardian',
    description: '',
    intentText: '',
    trigger: 'Manual',
    status: 'Draft',
    graph: createDefaultWorkflowGraph(),
    executions: 42,
    lastRun: 'stale',
    lastRunState: 'success',
    deletedAt: null,
    archivedAt: null,
    createdAt: new Date('2026-12-31T08:00:00.000Z'),
    updatedAt: new Date('2026-12-31T08:30:00.000Z'),
  };

  let aggregateCalls = 0;
  const handlers = createWorkflowHandlers({
    readDatabaseStatus: () => 'connected',
    WorkflowModel: {
      async findOne() {
        return workflowDoc;
      },
      async findOneAndUpdate(_filter, update) {
        return { ...workflowDoc, ...update };
      },
    },
    RunModel: {
      async aggregate(pipeline) {
        aggregateCalls += 1;
        assert.equal(pipeline[0].$match.owner.toString(), OWNER_ID);
        assert.equal(pipeline[0].$match.workflow.toString(), WORKFLOW_ID);
        return [{
          _id: WORKFLOW_ID,
          executions: 3,
          lastRunState: 'failed',
          latestRunAt: latestRunDate,
        }];
      },
    },
  });

  const getRes = createResponse();
  await handlers.getWorkflow(
    { user: { id: OWNER_ID }, params: { id: WORKFLOW_ID } },
    getRes,
    (err) => assert.fail(err)
  );
  assert.equal(getRes.statusCode, 200);
  assert.equal(getRes.body.workflow.executions, 3);
  assert.equal(getRes.body.workflow.lastRunState, 'failed');
  assert.equal(getRes.body.workflow.lastRun, latestRunDate.toISOString());

  const updateRes = createResponse();
  await handlers.updateWorkflow(
    { user: { id: OWNER_ID }, params: { id: WORKFLOW_ID }, body: { status: 'Active' } },
    updateRes,
    (err) => assert.fail(err)
  );
  assert.equal(updateRes.statusCode, 200);
  assert.equal(updateRes.body.workflow.status, 'Active');
  assert.equal(updateRes.body.workflow.executions, 3);
  assert.equal(updateRes.body.workflow.lastRunState, 'failed');
  assert.equal(aggregateCalls, 2);
});

test('getWorkflow returns clean zero-run summary when no persisted runs exist', async () => {
  const workflowDoc = {
    _id: WORKFLOW_ID,
    owner: OWNER_ID,
    name: 'Fresh workflow',
    status: 'Draft',
    graph: createDefaultWorkflowGraph(),
    executions: 0,
    lastRun: 'Never',
    lastRunState: 'success',
    deletedAt: null,
    archivedAt: null,
    createdAt: new Date('2026-12-31T08:00:00.000Z'),
    updatedAt: new Date('2026-12-31T08:00:00.000Z'),
  };

  const handlers = createWorkflowHandlers({
    readDatabaseStatus: () => 'connected',
    WorkflowModel: { async findOne() { return workflowDoc; } },
    RunModel: { async aggregate() { return []; } },
  });

  const res = createResponse();
  await handlers.getWorkflow(
    { user: { id: OWNER_ID }, params: { id: WORKFLOW_ID } },
    res,
    (err) => assert.fail(err)
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.workflow.executions, 0);
  assert.equal(res.body.workflow.lastRun, 'Never');
  assert.equal(res.body.workflow.lastRunState, null);
});
