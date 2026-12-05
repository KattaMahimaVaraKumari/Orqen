import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';
import {
  generateWorkflowFromDescription,
  WorkflowGenerationError,
} from '../src/services/workflowGenerator.js';

function mockResponse(content, { ok = true } = {}) {
  return {
    ok,
    status: ok ? 200 : 502,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
  };
}

function readyResponse(graph = createDefaultWorkflowGraph()) {
  return {
    status: 'ready',
    name: 'Deployment guard',
    description: 'Notify the team and create an incident when a deployment fails.',
    graph,
  };
}

test('generates a validated graph using a mocked Sarvam completion', async () => {
  let requestUrl;
  let requestOptions;
  let time = 0;
  const logs = [];
  const workflow = await generateWorkflowFromDescription(
    'When production deployment fails, notify engineering and create an issue.',
    {
      apiKey: 'test-sarvam-key',
      now: () => (time += 12),
      logger: {
        info: (message) => logs.push(message),
        error: (message) => logs.push(message),
      },
      fetchImpl: async (url, options) => {
        requestUrl = url;
        requestOptions = options;
        return mockResponse(readyResponse());
      },
    }
  );

  assert.equal(requestUrl, 'https://api.sarvam.ai/v1/chat/completions');
  assert.equal(requestOptions.headers.Authorization, 'Bearer test-sarvam-key');
  assert.equal(requestOptions.headers['api-subscription-key'], 'test-sarvam-key');
  const requestBody = JSON.parse(requestOptions.body);
  assert.equal(requestBody.model, 'sarvam-105b');
  assert.equal(requestBody.response_format.type, 'json_object');
  assert.match(requestBody.messages[1].content, /production deployment fails/);
  assert.equal(workflow.graph.nodes.length, 4);
  assert.equal(workflow.graph.edges.length, 3);
  assert.deepEqual(logs, [
    '[Sarvam] Workflow generation request succeeded; status=200 durationMs=12',
  ]);
  assert.equal(logs.join('\n').includes('test-sarvam-key'), false);
  assert.equal(logs.join('\n').includes('When production deployment fails'), false);
});

test('returns a clear clarification for unclear requests', async () => {
  await assert.rejects(
    generateWorkflowFromDescription('make an automation', {
      apiKey: 'test-sarvam-key',
      fetchImpl: async () => mockResponse({
        status: 'needs_clarification',
        message: 'What event should start this workflow?',
      }),
    }),
    (error) => error instanceof WorkflowGenerationError
      && error.statusCode === 422
      && error.message === 'What event should start this workflow?'
  );
});

test('rejects graphs that fail Orqen graph validation', async () => {
  const invalidGraph = createDefaultWorkflowGraph();
  invalidGraph.nodes[2].config.handler = 'shell.exec';

  await assert.rejects(
    generateWorkflowFromDescription('Notify the team when deployment fails.', {
      apiKey: 'test-sarvam-key',
      fetchImpl: async () => mockResponse(readyResponse(invalidGraph)),
    }),
    (error) => error instanceof WorkflowGenerationError
      && error.statusCode === 422
      && error.message.includes('not supported')
  );
});

test('rejects missing configuration without making a provider request', async () => {
  let requested = false;
  await assert.rejects(
    generateWorkflowFromDescription('Notify the team when deployment fails.', {
      apiKey: '',
      fetchImpl: async () => {
        requested = true;
        return mockResponse(readyResponse());
      },
    }),
    (error) => error instanceof WorkflowGenerationError && error.statusCode === 503
  );
  assert.equal(requested, false);
});

test('does not expose provider errors or response bodies', async () => {
  const logs = [];
  let time = 0;
  await assert.rejects(
    generateWorkflowFromDescription('Notify the team when deployment fails.', {
      apiKey: 'test-sarvam-key',
      now: () => (time += 8),
      logger: {
        info: (message) => logs.push(message),
        error: (message) => logs.push(message),
      },
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        text: async () => 'private provider detail',
      }),
    }),
    (error) => error instanceof WorkflowGenerationError
      && error.statusCode === 502
      && !error.message.includes('private provider detail')
  );
  assert.deepEqual(logs, [
    '[Sarvam] Workflow generation request failed; status=401 durationMs=8',
  ]);
  assert.equal(logs.join('\n').includes('test-sarvam-key'), false);
  assert.equal(logs.join('\n').includes('Notify the team'), false);
});

test('reports provider timeouts without leaving a pending request', async () => {
  await assert.rejects(
    generateWorkflowFromDescription('Notify the team when deployment fails.', {
      apiKey: 'test-sarvam-key',
      timeoutMs: 5,
      fetchImpl: async (_url, { signal }) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
    }),
    (error) => error instanceof WorkflowGenerationError
      && error.statusCode === 502
      && error.message.includes('took too long')
  );
});
