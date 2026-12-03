import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createDefaultWorkflowGraph } from '../src/services/workflowGraph.js';

process.env.SARVAM_API_KEY = 'test-sarvam-key';
const [{ default: app }] = await Promise.all([import('../src/app.js')]);

test('workflow generation endpoint validates requests and returns only validated mock output', async () => {
  const nativeFetch = globalThis.fetch;
  const providerCalls = [];
  let providerResponse = {
    ok: true,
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

  const server = app.listen(0);
  try {
    await once(server, 'listening');
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/workflows/generate`;
    const post = (body) => nativeFetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
  } finally {
    globalThis.fetch = nativeFetch;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
