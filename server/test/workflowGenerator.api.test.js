import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import mongoose from 'mongoose';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.SARVAM_API_KEY = 'test-sarvam-key';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_generator_api_test_${process.pid}`;
const [{ default: app }] = await Promise.all([import('../src/app.js')]);

test('workflow generation endpoint validates requests and returns only validated mock output', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const nativeFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalWarn = console.warn;
  const originalError = console.error;
  const providerCalls = [];
  const logs = [];
  let providerResponse = {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{
        message: {
          content: JSON.stringify({
            status: 'ready',
            name: 'Deployment guard',
            description: 'Notify engineering on failed deployments.',
            graph: createDefaultWorkflowGraph(),
          }),
        },
      }],
    }),
  };
  globalThis.fetch = async (url, options) => {
    if (url === 'https://api.sarvam.ai/v1/chat/completions') {
      providerCalls.push({ url, options });
      return providerResponse;
    }
    return nativeFetch(url, options);
  };
  console.info = (message) => logs.push(message);
  console.warn = (message) => logs.push(message);
  console.error = (message) => logs.push(message);

  const server = app.listen(0);
  try {
    await once(server, 'listening');
    const apiRoot = `http://127.0.0.1:${server.address().port}/api`;
    const signupRes = await nativeFetch(`${apiRoot}/auth/signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({
        name: 'AI Tester',
        email: 'ai-tester@example.com',
        password: 'GeneratorPassword123!',
      }),
    });
    assert.equal(signupRes.status, 201);
    const cookieMatch = signupRes.headers.get('set-cookie')?.match(/(orqen_session=[^;]+)/);
    assert.ok(cookieMatch);
    const cookie = cookieMatch[1];

    const baseUrl = `${apiRoot}/workflows/generate`;
    const post = (body) => nativeFetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:5173',
        Cookie: cookie,
      },
      body: JSON.stringify(body),
    });

    const validResponse = await post({
      description: 'Notify engineering when production deployment fails.',
    });
    const validBody = await validResponse.json();
    assert.equal(validResponse.status, 200);
    assert.equal(validBody.workflow.name, 'Deployment guard');
    assert.equal(validBody.workflow.graph.nodes.length, 4);
    assert.equal(providerCalls.length, 1);
    assert.equal(providerCalls[0].options.headers['api-subscription-key'], 'test-sarvam-key');
    assert.equal(JSON.stringify(validBody).includes('test-sarvam-key'), false);

    const invalidRequest = await post({ description: '' });
    assert.equal(invalidRequest.status, 400);
    assert.match((await invalidRequest.json()).message, /Describe the workflow/);
    assert.equal(providerCalls.length, 1);

    providerResponse = { ok: false, status: 401 };
    const providerError = await post({ description: 'Generate an incident workflow.' });
    const providerErrorBody = await providerError.json();
    assert.equal(providerError.status, 502);
    assert.match(providerErrorBody.message, /Sarvam could not generate/);
    assert.equal(JSON.stringify(providerErrorBody).includes('test-sarvam-key'), false);
    assert.deepEqual(logs.map((message) => message.replace(/durationMs=\d+/, 'durationMs=<n>')), [
      '[AI Workflow Generation] Request started',
      '[Sarvam] Workflow generation request succeeded; status=200 durationMs=<n>',
      '[AI Workflow Generation] Request completed; status=200',
      '[AI Workflow Generation] Request started',
      '[AI Workflow Generation] Request failed; status=400',
      '[AI Workflow Generation] Request started',
      '[Sarvam] Workflow generation request failed; status=401 durationMs=<n>',
      '[AI Workflow Generation] Request failed; status=502',
    ]);
    assert.equal(logs.join('\n').includes('test-sarvam-key'), false);
    assert.equal(logs.join('\n').includes('Notify engineering when production'), false);
  } finally {
    globalThis.fetch = nativeFetch;
    console.info = originalInfo;
    console.warn = originalWarn;
    console.error = originalError;
    await mongoose.connection.dropDatabase();
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await mongoose.disconnect();
  }
});
