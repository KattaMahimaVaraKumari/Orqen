import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import { once } from 'node:events';

process.env.DEMO_MODE = 'true';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.DEMO_DATABASE_NAME = `orqen_demo_security_test_${process.pid}`;
process.env.MONGO_URI = `mongodb://localhost:27017/${process.env.DEMO_DATABASE_NAME}`;
process.env.SARVAM_API_KEY = 'test-sarvam-key';

const [
  { default: app },
  { default: Workflow },
  { default: Run },
  { default: DemoUsage },
  { createDefaultWorkflowGraph },
  { DEMO_LIMITS, assertDemoDatabaseName, isDemoMode },
  { initializeDemoLimits },
  { errorHandler },
  { createRateLimiter },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/workflow.model.js'),
  import('../src/models/run.model.js'),
  import('../src/models/demoUsage.model.js'),
  import('../src/services/workflowGraph.js'),
  import('../src/config/demoMode.js'),
  import('../src/services/demoLimits.js'),
  import('../src/middleware/errorHandler.js'),
  import('../src/middleware/rateLimit.js'),
]);

const TEST_ORIGIN = 'http://localhost:5173';

function extractCookie(response) {
  const header = response.headers.get('set-cookie');
  const match = header?.match(/(orqen_session=[^;]+)/);
  return match ? match[1] : null;
}

async function listen(targetApp) {
  const server = targetApp.listen(0);
  await once(server, 'listening');
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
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
  return { response, body: await response.json(), cookie: extractCookie(response) };
}

test('demo mode is server-controlled and requires the configured dedicated database', () => {
  assert.equal(isDemoMode(), true);
  assert.doesNotThrow(() => assertDemoDatabaseName(process.env.DEMO_DATABASE_NAME));
  assert.throws(
    () => assertDemoDatabaseName('private_orqen'),
    /does not match DEMO_DATABASE_NAME/
  );
  process.env.DEMO_MODE = 'false';
  assert.equal(isDemoMode(), false);
  assert.throws(() => {
    process.env.DEMO_MODE = 'enabled';
    isDemoMode();
  }, /must be set to true or false/);
  process.env.DEMO_MODE = 'true';
});

test('clients cannot enable demo mode with a request header', async () => {
  process.env.DEMO_MODE = 'false';
  const testApp = express();
  testApp.get('/', (_req, res) => res.json({ demo: isDemoMode() }));
  const { server, baseUrl } = await listen(testApp);
  try {
    const { body } = await request(baseUrl, '/', {
      headers: { 'x-demo-mode': 'true' },
    });
    assert.equal(body.demo, false);
  } finally {
    process.env.DEMO_MODE = 'true';
    await new Promise((resolve) => server.close(resolve));
  }
});

test('rate limit middleware blocks excess requests and resets after its window', async () => {
  process.env.DEMO_MODE = 'false';
  let now = 1000;
  const limiter = createRateLimiter({
    windowMs: 1000,
    maxRequests: 2,
    now: () => now,
  });
  const testApp = express();
  testApp.get('/', limiter, (_req, res) => res.json({ success: true }));
  const { server, baseUrl } = await listen(testApp);
  try {
    assert.equal((await request(baseUrl, '/')).response.status, 200);
    assert.equal((await request(baseUrl, '/')).response.status, 200);
    const limited = await request(baseUrl, '/');
    assert.equal(limited.response.status, 429);
    assert.equal(limited.response.headers.get('retry-after'), '1');
    now += 1000;
    assert.equal((await request(baseUrl, '/')).response.status, 200);
  } finally {
    process.env.DEMO_MODE = 'true';
    await new Promise((resolve) => server.close(resolve));
  }
});

test('public API errors do not expose internal messages, paths, or stacks', async () => {
  const testApp = express();
  testApp.get('/private-route', (_req, _res, next) => {
    next(new Error('database password and internal connection details'));
  });
  testApp.use(errorHandler);
  const { server, baseUrl } = await listen(testApp);
  try {
    const { response, body } = await request(baseUrl, '/private-route');
    assert.equal(response.status, 500);
    assert.equal(body.message, 'An unexpected server error occurred.');
    assert.equal(JSON.stringify(body).includes('password'), false);
    assert.equal(Object.hasOwn(body, 'stack'), false);
    assert.equal(Object.hasOwn(body, 'path'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('demo API enforces quotas and write/run limits', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const { server, baseUrl: rootUrl } = await listen(app);
  const baseUrl = `${rootUrl}/api`;
  let workflowId;

  try {
    await initializeDemoLimits();
    const limiterOne = createRateLimiter({
      scope: `distributed-test-${process.pid}`,
      windowMs: 60000,
      maxRequests: 2,
      keyGenerator: () => 'shared-test-client',
    });
    const limiterTwo = createRateLimiter({
      scope: `distributed-test-${process.pid}`,
      windowMs: 60000,
      maxRequests: 2,
      keyGenerator: () => 'shared-test-client',
    });
    const limiterApp = express();
    limiterApp.get('/first', limiterOne, (_req, res) => res.json({ success: true }));
    limiterApp.get('/second', limiterTwo, (_req, res) => res.json({ success: true }));
    const limiterServer = await listen(limiterApp);
    try {
      assert.equal((await request(limiterServer.baseUrl, '/first')).response.status, 200);
      assert.equal((await request(limiterServer.baseUrl, '/second')).response.status, 200);
      assert.equal((await request(limiterServer.baseUrl, '/first')).response.status, 429);
    } finally {
      await new Promise((resolve) => limiterServer.server.close(resolve));
    }

    const demoSignup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Demo Security User',
        email: 'demo-security@example.com',
        password: 'DemoSecurityPassword123!',
      }),
    });
    assert.equal(demoSignup.response.status, 201);
    const cookie = demoSignup.cookie;

    const create = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Public demo workflow' }),
    });
    assert.equal(create.response.status, 201);
    workflowId = create.body.workflow.id;

    const demoList = await request(baseUrl, '/workflows', { cookie });
    assert.equal(demoList.response.status, 200);
    assert.equal(demoList.body.demoMode, true);

    const unsupportedAction = structuredClone(createDefaultWorkflowGraph());
    unsupportedAction.nodes[2].config.handler = 'real.slack.send';
    const rejectedGraph = await request(baseUrl, `/workflows/${workflowId}/graph`, {
      method: 'PUT',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(unsupportedAction),
    });
    assert.equal(rejectedGraph.response.status, 400);
    assert.match(rejectedGraph.body.message, /not supported/);

    await DemoUsage.updateOne(
      { _id: 'public-demo' },
      { $set: { workflows: DEMO_LIMITS.workflows } }
    );
    const workflowCountBefore = await Workflow.countDocuments();
    const workflowQuota = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json', 'x-demo-mode': 'false' },
      body: JSON.stringify({ name: 'Over quota workflow' }),
    });
    assert.equal(workflowQuota.response.status, 429);
    assert.match(workflowQuota.body.message, /workflow limit/i);
    assert.equal(await Workflow.countDocuments(), workflowCountBefore);

    await DemoUsage.updateOne(
      { _id: 'public-demo' },
      { $set: { workflows: 0 } }
    );
    for (let index = 0; index < 57; index += 1) {
      const update = await request(baseUrl, `/workflows/${workflowId}`, {
        method: 'PUT',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Updated demo workflow ${index}` }),
      });
      assert.equal(update.response.status, 200);
    }
    const writeRateLimited = await request(baseUrl, `/workflows/${workflowId}`, {
      method: 'PUT',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Write limit exceeded' }),
    });
    assert.equal(writeRateLimited.response.status, 429);
    assert.match(writeRateLimited.body.message, /Workflow change limit/i);

    await DemoUsage.updateOne(
      { _id: 'public-demo' },
      { $set: { workflows: 1, runs: DEMO_LIMITS.runs } }
    );
    const runQuota = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(runQuota.response.status, 429);
    assert.match(runQuota.body.message, /run limit/i);

    await DemoUsage.updateOne({ _id: 'public-demo' }, { $set: { runs: 0 } });
    for (let index = 0; index < 28; index += 1) {
      const run = await request(baseUrl, `/workflows/${workflowId}/runs`, {
        method: 'POST',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(run.response.status, 201);
    }
    const finalAllowedRun = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(finalAllowedRun.response.status, 201);
    const runRateLimited = await request(baseUrl, `/workflows/${workflowId}/runs`, {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(runRateLimited.response.status, 429);
    assert.match(runRateLimited.body.message, /Run limit/i);

    assert.equal(await Run.countDocuments({ workflow: workflowId }), 29);
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});

test('AI generation is rate limited before any provider request', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const nativeFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalWarn = console.warn;
  const originalError = console.error;
  const providerCalls = [];
  const logs = [];
  globalThis.fetch = async (url, options) => {
    if (url === 'https://api.sarvam.ai/v1/chat/completions') {
      providerCalls.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                status: 'ready',
                name: 'Mocked AI workflow',
                description: 'A mock-generated workflow graph.',
                graph: createDefaultWorkflowGraph(),
              }),
            },
          }],
        }),
      };
    }
    return nativeFetch(url, options);
  };
  console.info = (message) => logs.push(message);
  console.warn = (message) => logs.push(message);
  console.error = (message) => logs.push(message);

  const { server, baseUrl: rootUrl } = await listen(app);
  try {
    const signup = await request(`${rootUrl}/api`, '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'AI Demo Limit User',
        email: 'ai-demo-limit@example.com',
        password: 'AiDemoPassword123!',
      }),
    });
    assert.equal(signup.response.status, 201);
    const cookie = signup.cookie;

    for (let index = 0; index < 5; index += 1) {
      const generated = await request(`${rootUrl}/api`, '/workflows/generate', {
        method: 'POST',
        cookie,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: `Safe test request ${index}` }),
      });
      assert.equal(generated.response.status, 200);
    }
    const limited = await request(`${rootUrl}/api`, '/workflows/generate', {
      method: 'POST',
      cookie,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: 'Must not reach provider' }),
    });
    assert.equal(limited.response.status, 429);
    assert.match(limited.body.message, /AI generation limit/i);
    assert.equal(providerCalls.length, 5);
    assert.equal(logs.join('\n').includes('test-sarvam-key'), false);
    assert.equal(logs.join('\n').includes('Safe test request'), false);
  } finally {
    globalThis.fetch = nativeFetch;
    console.info = originalInfo;
    console.warn = originalWarn;
    console.error = originalError;
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
