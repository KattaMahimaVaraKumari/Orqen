import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import mongoose from 'mongoose';

const execFileAsync = promisify(execFile);
const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173,https://app.orqen.example';
process.env.SARVAM_API_KEY = 'test-sarvam-key';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_ownership_test_${process.pid}`;

const [
  { default: app, CorsConfigurationError, resolveTrustProxy, validateCorsConfiguration },
  { default: Workflow },
  { default: Run },
  { default: RateLimitWindow },
  { createDefaultWorkflowGraph },
  { executeSavedWorkflow, interruptStaleRuns, STALE_RUN_THRESHOLD_MS },
  { MigrationGuardError, migrateLegacyOwnership, parseCliArgs },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/workflow.model.js'),
  import('../src/models/run.model.js'),
  import('../src/models/rateLimitWindow.model.js'),
  import('../src/services/workflowGraph.js'),
  import('../src/services/executionEngine.js'),
  import('../src/scripts/migrateLegacyOwnership.js'),
]);

const PRIMARY_ORIGIN = 'http://localhost:5173';
const SECONDARY_ORIGIN = 'https://app.orqen.example';

function extractCookie(response) {
  const header = response.headers.get('set-cookie');
  const match = header?.match(/(orqen_session=[^;]+)/);
  return match ? match[1] : null;
}

async function request(baseUrl, path, { method = 'GET', body, cookie, origin = PRIMARY_ORIGIN, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }
  if (origin !== null && origin !== undefined) {
    reqHeaders.Origin = origin;
  }
  if (cookie) {
    reqHeaders.Cookie = cookie;
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  return { response, data, cookie: extractCookie(response) };
}

test('resolveTrustProxy safely parses reverse proxy settings', () => {
  assert.equal(resolveTrustProxy(undefined), false);
  assert.equal(resolveTrustProxy('false'), false);
  assert.equal(resolveTrustProxy('0'), false);
  assert.equal(resolveTrustProxy('true'), 1);
  assert.equal(resolveTrustProxy('2'), 2);
  assert.equal(resolveTrustProxy('loopback'), 'loopback');
  assert.equal(resolveTrustProxy('invalid-policy'), false);
});

test('production CORS validation fails closed on missing or invalid origins and permits valid ones', async () => {
  assert.throws(
    () => validateCorsConfiguration(null, { nodeEnv: 'production' }),
    (err) => err instanceof CorsConfigurationError && /cannot default to localhost/i.test(err.message)
  );
  assert.throws(
    () => validateCorsConfiguration('   ', { nodeEnv: 'production' }),
    CorsConfigurationError
  );
  assert.throws(
    () => validateCorsConfiguration('http://localhost:5173', { nodeEnv: 'production' }),
    (err) => err instanceof CorsConfigurationError && /localhost or loopback/i.test(err.message)
  );
  assert.throws(
    () => validateCorsConfiguration('http://127.0.0.1:5173', { nodeEnv: 'production' }),
    CorsConfigurationError
  );
  assert.throws(
    () => validateCorsConfiguration('https://app.orqen.example,', { nodeEnv: 'production' }),
    CorsConfigurationError
  );
  assert.throws(
    () => validateCorsConfiguration('*', { nodeEnv: 'production' }),
    CorsConfigurationError
  );
  assert.throws(
    () => validateCorsConfiguration('not-a-url', { nodeEnv: 'production' }),
    CorsConfigurationError
  );

  const validSingle = validateCorsConfiguration('https://app.orqen.example', { nodeEnv: 'production' });
  assert.deepEqual([...validSingle], ['https://app.orqen.example']);

  const validMulti = validateCorsConfiguration(
    'https://app.orqen.example, https://staging.orqen.example/',
    { nodeEnv: 'production' }
  );
  assert.deepEqual([...validMulti], ['https://app.orqen.example', 'https://staging.orqen.example']);

  const devDefault = validateCorsConfiguration(null, { nodeEnv: 'development' });
  assert.deepEqual([...devDefault], ['http://localhost:5173']);

  await assert.rejects(
    () => execFileAsync(process.execPath, ['--input-type=module', '-e', "import './src/app.js';"], {
      cwd: SERVER_ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        CORS_ORIGIN: '',
      },
    }),
    (err) => err.code !== 0 && /CorsConfigurationError/.test(err.stderr || '')
  );

  await assert.rejects(
    () => execFileAsync(process.execPath, ['--input-type=module', '-e', "import './src/app.js';"], {
      cwd: SERVER_ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        CORS_ORIGIN: 'http://localhost:5173',
      },
    }),
    (err) => err.code !== 0 && /CorsConfigurationError/.test(err.stderr || '')
  );

  const validBoot = await execFileAsync(
    process.execPath,
    ['--input-type=module', '-e', "import './src/app.js'; console.log('APP_BOOT_OK');"],
    {
      cwd: SERVER_ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://app.orqen.example,https://admin.orqen.example',
      },
    }
  );
  assert.match(validBoot.stdout, /APP_BOOT_OK/);
});

test('migrateLegacyOwnership CLI parser requires explicit apply and confirmation flags', () => {
  assert.deepEqual(
    parseCliArgs(['--email', 'owner@example.com']),
    { ownerEmail: 'owner@example.com', apply: false, confirmClaimAllWorkflows: false }
  );
  assert.deepEqual(
    parseCliArgs(['--email=owner@example.com', '--dry-run']),
    { ownerEmail: 'owner@example.com', apply: false, confirmClaimAllWorkflows: false }
  );
  assert.deepEqual(
    parseCliArgs(['--email', 'owner@example.com', '--apply', '--confirm-claim-all-workflows']),
    { ownerEmail: 'owner@example.com', apply: true, confirmClaimAllWorkflows: true }
  );
  assert.throws(() => parseCliArgs(['--email']), MigrationGuardError);
  assert.throws(() => parseCliArgs(['--email', 'owner@example.com', '--claim-all']), MigrationGuardError);
});

test('multi-user ownership, unauthenticated 401s, CSRF 403s, multi-origin CORS, user rate limits, and legacy migration', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Workflow.syncIndexes(), Run.syncIndexes(), RateLimitWindow.syncIndexes()]);

  const nativeFetch = globalThis.fetch;
  let sarvamCalls = 0;
  globalThis.fetch = async (url, options) => {
    if (url === 'https://api.sarvam.ai/v1/chat/completions') {
      sarvamCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({
                status: 'ready',
                name: 'AI Draft',
                description: 'Mocked AI generated workflow.',
                graph: createDefaultWorkflowGraph(),
              }),
            },
          }],
        }),
      };
    }
    return nativeFetch(url, options);
  };

  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    // 1. Public health check remains open
    const health = await request(baseUrl, '/health', { origin: null });
    assert.equal(health.response.status, 200);
    assert.equal(health.data.database.connected, true);

    // 2. Unauthenticated requests to every workflow/run endpoint return 401
    const fakeId = '000000000000000000000001';
    const unauthEndpoints = [
      ['GET', '/workflows'],
      ['POST', '/workflows'],
      ['POST', '/workflows/generate'],
      ['GET', `/workflows/${fakeId}`],
      ['PUT', `/workflows/${fakeId}`],
      ['DELETE', `/workflows/${fakeId}`],
      ['GET', `/workflows/${fakeId}/graph`],
      ['PUT', `/workflows/${fakeId}/graph`],
      ['POST', `/workflows/${fakeId}/runs`],
      ['GET', '/runs'],
      ['GET', `/runs/${fakeId}`],
    ];
    for (const [method, path] of unauthEndpoints) {
      const res = await request(baseUrl, path, { method, origin: null });
      assert.equal(res.response.status, 401, `${method} ${path} should return 401`);
    }

    // 3. Sign up User A and User B
    const userASignup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      body: { name: 'User A', email: 'user-a@example.com', password: 'PasswordA123!' },
    });
    assert.equal(userASignup.response.status, 201);
    const cookieA = userASignup.cookie;
    const userAId = userASignup.data.user.id;

    const userBSignup = await request(baseUrl, '/auth/signup', {
      method: 'POST',
      body: { name: 'User B', email: 'user-b@example.com', password: 'PasswordB123!' },
    });
    assert.equal(userBSignup.response.status, 201);
    const cookieB = userBSignup.cookie;
    const userBId = userBSignup.data.user.id;

    // 4. Client-supplied owner/deletedAt fields are ignored; owner comes from req.user.id
    const createdByB = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie: cookieB,
      body: {
        name: 'User B Private Flow',
        owner: userAId,
        deletedAt: '2020-01-01T00:00:00.000Z',
        archivedAt: '2020-01-01T00:00:00.000Z',
      },
    });
    assert.equal(createdByB.response.status, 201);
    const wfBId = createdByB.data.workflow.id;
    const storedWfB = await Workflow.findById(wfBId);
    assert.equal(storedWfB.owner.toString(), userBId);
    assert.equal(storedWfB.deletedAt, null);
    assert.equal(storedWfB.archivedAt, null);

    // User B updates graph and executes workflow
    const updatedGraphB = createDefaultWorkflowGraph();
    updatedGraphB.nodes[0].config.detail = 'user-b-secret-repo';
    const saveGraphB = await request(baseUrl, `/workflows/${wfBId}/graph`, {
      method: 'PUT',
      cookie: cookieB,
      body: updatedGraphB,
    });
    assert.equal(saveGraphB.response.status, 200);

    const runBRes = await request(baseUrl, `/workflows/${wfBId}/runs`, {
      method: 'POST',
      cookie: cookieB,
      body: {},
    });
    assert.equal(runBRes.response.status, 201);
    const runBId = runBRes.data.run.id;
    const storedRunB = await Run.findById(runBId);
    assert.equal(storedRunB.owner.toString(), userBId);

    // 5. User A creates and runs their own workflow
    const createdByA = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie: cookieA,
      body: { name: 'User A Flow' },
    });
    assert.equal(createdByA.response.status, 201);
    const wfAId = createdByA.data.workflow.id;

    const runARes = await request(baseUrl, `/workflows/${wfAId}/runs`, {
      method: 'POST',
      cookie: cookieA,
      body: { triggerInput: { deployment: { state: 'success' } } },
    });
    assert.equal(runARes.response.status, 201);
    const runAId = runARes.data.run.id;

    // 6. Cross-user isolation: User A cannot read, edit, delete, or execute User B's workflows or runs
    const crossReads = [
      ['GET', `/workflows/${wfBId}`],
      ['GET', `/workflows/${wfBId}/graph`],
      ['PUT', `/workflows/${wfBId}`, { name: 'Hijacked', owner: userAId }],
      ['PUT', `/workflows/${wfBId}/graph`, createDefaultWorkflowGraph()],
      ['DELETE', `/workflows/${wfBId}`],
      ['POST', `/workflows/${wfBId}/runs`, {}],
      ['GET', `/runs/${runBId}`],
    ];
    for (const [method, path, body] of crossReads) {
      const res = await request(baseUrl, path, { method, cookie: cookieA, body });
      assert.equal(res.response.status, 404, `User A ${method} ${path} must return 404`);
    }

    // Confirm User B's workflow was not modified or deleted
    const verifyWfB = await Workflow.findById(wfBId);
    assert.equal(verifyWfB.name, 'User B Private Flow');
    assert.equal(verifyWfB.deletedAt, null);

    // 7. User A's workflow list, dashboard metrics, and run list only contain User A's data
    const listA = await request(baseUrl, '/workflows', { cookie: cookieA });
    assert.equal(listA.response.status, 200);
    assert.deepEqual(listA.data.workflows.map((w) => w.id), [wfAId]);
    assert.equal(listA.data.dashboard.activeWorkflowCount, 1);
    assert.equal(listA.data.dashboard.totalRuns, 1);
    assert.equal(listA.data.dashboard.recentRuns.length, 1);
    assert.equal(listA.data.dashboard.recentRuns[0].id, runAId);

    const runsA = await request(baseUrl, '/runs', { cookie: cookieA });
    assert.equal(runsA.response.status, 200);
    assert.deepEqual(runsA.data.runs.map((r) => r.id), [runAId]);

    const filteredRunsA = await request(baseUrl, `/runs?workflowId=${wfBId}`, { cookie: cookieA });
    assert.equal(filteredRunsA.response.status, 200);
    assert.deepEqual(filteredRunsA.data.runs, []);

    // 8. Cross-origin & missing-origin CSRF rejections on authenticated mutations + multi-origin support
    const evilOriginPost = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie: cookieA,
      origin: 'https://evil.example',
      body: { name: 'CSRF Flow' },
    });
    assert.equal(evilOriginPost.response.status, 403);

    const missingOriginPut = await request(baseUrl, `/workflows/${wfAId}`, {
      method: 'PUT',
      cookie: cookieA,
      origin: null,
      body: { name: 'No Origin' },
    });
    assert.equal(missingOriginPut.response.status, 403);

    const evilOriginAi = await request(baseUrl, '/workflows/generate', {
      method: 'POST',
      cookie: cookieA,
      origin: 'https://evil.example',
      body: { description: 'Alert on deploy fail' },
    });
    assert.equal(evilOriginAi.response.status, 403);
    assert.equal(sarvamCalls, 0);

    // Secondary configured origin works consistently in both CORS headers and CSRF check
    const secondaryCors = await request(baseUrl, '/workflows', {
      method: 'POST',
      cookie: cookieA,
      origin: SECONDARY_ORIGIN,
      body: { name: 'Multi-Origin Workflow' },
    });
    assert.equal(secondaryCors.response.status, 201);
    assert.equal(secondaryCors.response.headers.get('access-control-allow-origin'), SECONDARY_ORIGIN);

    // 9. Persistent shared rate limiting isolates authenticated users & enforces AI limits
    for (let i = 0; i < 5; i += 1) {
      const genA = await request(baseUrl, '/workflows/generate', {
        method: 'POST',
        cookie: cookieA,
        body: { description: `User A prompt ${i}` },
      });
      assert.equal(genA.response.status, 200);
    }
    const genALimited = await request(baseUrl, '/workflows/generate', {
      method: 'POST',
      cookie: cookieA,
      body: { description: 'User A sixth prompt' },
    });
    assert.equal(genALimited.response.status, 429);

    // User B from the same IP has an independent authenticated quota
    const genB = await request(baseUrl, '/workflows/generate', {
      method: 'POST',
      cookie: cookieB,
      body: { description: 'User B first prompt' },
    });
    assert.equal(genB.response.status, 200);
    assert.ok((await RateLimitWindow.countDocuments()) >= 2);

    // 10. Soft deletion preserves owner's run history and blocks further User B mutations
    const deleteB = await request(baseUrl, `/workflows/${wfBId}`, {
      method: 'DELETE',
      cookie: cookieB,
    });
    assert.equal(deleteB.response.status, 200);
    const listBAfterDelete = await request(baseUrl, '/workflows', { cookie: cookieB });
    assert.equal(listBAfterDelete.data.workflows.length, 0);
    assert.equal(listBAfterDelete.data.dashboard.totalRuns, 1);

    const userBGetsOwnDeletedRun = await request(baseUrl, `/runs/${runBId}`, { cookie: cookieB });
    assert.equal(userBGetsOwnDeletedRun.response.status, 200);

    // User A still gets 404 (not 410) for User B's deleted workflow
    const userADeleteCheck = await request(baseUrl, `/workflows/${wfBId}`, {
      method: 'PUT',
      cookie: cookieA,
      body: { name: 'Probe deleted workflow' },
    });
    assert.equal(userADeleteCheck.response.status, 404);

    // 11. Stale run recovery supports owner scoping without touching other users' runs
    const staleDate = new Date(Date.now() - STALE_RUN_THRESHOLD_MS - 5000);
    const staleRunA = await Run.create({
      owner: userAId,
      workflow: wfAId,
      workflowName: 'User A Flow',
      status: 'running',
      startedAt: staleDate,
      triggerInput: {},
      nodes: [],
    });
    const staleRunB = await Run.create({
      owner: userBId,
      workflow: wfBId,
      workflowName: 'User B Private Flow',
      status: 'running',
      startedAt: staleDate,
      triggerInput: {},
      nodes: [],
    });
    const recoveredCount = await interruptStaleRuns(new Date(), { ownerId: userAId });
    assert.equal(recoveredCount, 1);
    assert.equal((await Run.findById(staleRunA._id)).status, 'interrupted');
    assert.equal((await Run.findById(staleRunB._id)).status, 'running');

    // Also verify executeSavedWorkflow rejects ownerless workflow documents
    await assert.rejects(
      () => executeSavedWorkflow({ _id: new mongoose.Types.ObjectId(), name: 'No Owner', graph: createDefaultWorkflowGraph() }),
      /owner is required/i
    );

    // 12. Idempotent legacy migration dry-run, explicit confirmation, and orphan preservation (isolated in test DB)
    const legacyWfId = new mongoose.Types.ObjectId();
    await Workflow.collection.insertOne({
      _id: legacyWfId,
      name: 'Legacy Ownerless Flow',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const legacyRunLinkedToOwnedWfId = new mongoose.Types.ObjectId();
    await Run.collection.insertOne({
      _id: legacyRunLinkedToOwnedWfId,
      workflow: wfBId,
      workflowName: 'User B Private Flow',
      status: 'succeeded',
      startedAt: new Date(),
      triggerInput: {},
      nodes: [],
    });
    const legacyRunLinkedToOwnerlessWfId = new mongoose.Types.ObjectId();
    await Run.collection.insertOne({
      _id: legacyRunLinkedToOwnerlessWfId,
      workflow: legacyWfId,
      workflowName: 'Legacy Ownerless Flow',
      status: 'succeeded',
      startedAt: new Date(),
      triggerInput: {},
      nodes: [],
    });
    const missingWorkflowId = new mongoose.Types.ObjectId();
    const orphanedRunId = new mongoose.Types.ObjectId();
    await Run.collection.insertOne({
      _id: orphanedRunId,
      workflow: missingWorkflowId,
      workflowName: 'Missing Workflow Run',
      status: 'succeeded',
      startedAt: new Date(),
      triggerInput: {},
      nodes: [],
    });

    await assert.rejects(
      () => migrateLegacyOwnership({
        ownerEmail: 'nonexistent@example.com',
        apply: true,
        confirmClaimAllWorkflows: true,
      }),
      MigrationGuardError
    );

    const dryRunWithoutConfirm = await migrateLegacyOwnership({
      ownerEmail: 'user-a@example.com',
      apply: false,
      logger: { info() {} },
    });
    assert.equal(dryRunWithoutConfirm.applied, false);
    assert.equal(dryRunWithoutConfirm.ownerlessWorkflowCount, 1);
    assert.equal(dryRunWithoutConfirm.workflowsToAssign, 0);
    assert.equal(dryRunWithoutConfirm.workflowsPreserved, 1);
    assert.equal(dryRunWithoutConfirm.ownerlessRunCount, 3);
    assert.equal(dryRunWithoutConfirm.runsMatchedToExistingWorkflowOwner, 1);
    assert.equal(dryRunWithoutConfirm.runsLinkedToOwnerlessWorkflow, 1);
    assert.equal(dryRunWithoutConfirm.runsToAssign, 1);
    assert.equal(dryRunWithoutConfirm.orphanedRunsPreserved, 1);
    assert.equal(dryRunWithoutConfirm.runsPreserved, 2);
    assert.equal(dryRunWithoutConfirm.modifiedWorkflows, 0);
    assert.equal(dryRunWithoutConfirm.modifiedRuns, 0);

    // Dry-run even with confirmClaimAllWorkflows performs zero writes
    const dryRunWithConfirm = await migrateLegacyOwnership({
      ownerEmail: 'user-a@example.com',
      apply: false,
      confirmClaimAllWorkflows: true,
      logger: { info() {} },
    });
    assert.equal(dryRunWithConfirm.applied, false);
    assert.equal(dryRunWithConfirm.workflowsToAssign, 1);
    assert.equal(dryRunWithConfirm.workflowsPreserved, 0);
    assert.equal(dryRunWithConfirm.runsToAssign, 2);
    assert.equal(dryRunWithConfirm.orphanedRunsPreserved, 1);
    assert.equal(dryRunWithConfirm.runsPreserved, 1);
    assert.equal((await Workflow.findById(legacyWfId)).owner, undefined);
    assert.equal((await Run.findById(legacyRunLinkedToOwnedWfId)).owner, undefined);
    assert.equal((await Run.findById(legacyRunLinkedToOwnerlessWfId)).owner, undefined);
    assert.equal((await Run.findById(orphanedRunId)).owner, undefined);

    // Refuses --apply when ownerless workflows exist without explicit confirmation
    await assert.rejects(
      () => migrateLegacyOwnership({
        ownerEmail: 'user-a@example.com',
        apply: true,
        confirmClaimAllWorkflows: false,
        logger: { info() {} },
      }),
      MigrationGuardError
    );
    assert.equal((await Workflow.findById(legacyWfId)).owner, undefined);
    assert.equal((await Run.findById(legacyRunLinkedToOwnedWfId)).owner, undefined);
    assert.equal((await Run.findById(legacyRunLinkedToOwnerlessWfId)).owner, undefined);
    assert.equal((await Run.findById(orphanedRunId)).owner, undefined);

    // Applying with explicit confirmation assigns ownerless workflow & linked runs,
    // preserves orphaned runs as ownerless, and leaves already-owned records untouched
    const firstApply = await migrateLegacyOwnership({
      ownerEmail: 'user-a@example.com',
      apply: true,
      confirmClaimAllWorkflows: true,
      logger: { info() {} },
    });
    assert.equal(firstApply.applied, true);
    assert.equal(firstApply.modifiedWorkflows, 1);
    assert.equal(firstApply.modifiedRuns, 2);
    assert.equal(firstApply.orphanedRunsPreserved, 1);
    assert.equal(firstApply.runsPreserved, 1);
    assert.equal((await Workflow.findById(legacyWfId)).owner.toString(), userAId);
    assert.equal((await Run.findById(legacyRunLinkedToOwnedWfId)).owner.toString(), userBId);
    assert.equal((await Run.findById(legacyRunLinkedToOwnerlessWfId)).owner.toString(), userAId);
    assert.equal((await Run.findById(orphanedRunId)).owner, undefined);
    assert.equal((await Workflow.findById(wfBId)).owner.toString(), userBId);
    assert.equal((await Run.findById(runBId)).owner.toString(), userBId);

    // Re-running migration is idempotent: already-owned records & orphaned runs stay unchanged
    const secondApply = await migrateLegacyOwnership({
      ownerEmail: 'user-a@example.com',
      apply: true,
      confirmClaimAllWorkflows: true,
      logger: { info() {} },
    });
    assert.equal(secondApply.ownerlessWorkflowCount, 0);
    assert.equal(secondApply.ownerlessRunCount, 1);
    assert.equal(secondApply.orphanedRunsPreserved, 1);
    assert.equal(secondApply.runsPreserved, 1);
    assert.equal(secondApply.modifiedWorkflows, 0);
    assert.equal(secondApply.modifiedRuns, 0);
    assert.equal((await Run.findById(legacyRunLinkedToOwnedWfId)).owner.toString(), userBId);
    assert.equal((await Run.findById(orphanedRunId)).owner, undefined);

    // Orphaned run stays hidden from both User A and User B via API
    assert.equal((await request(baseUrl, `/runs/${orphanedRunId}`, { cookie: cookieA })).response.status, 404);
    assert.equal((await request(baseUrl, `/runs/${orphanedRunId}`, { cookie: cookieB })).response.status, 404);
  } finally {
    globalThis.fetch = nativeFetch;
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});
