import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createLogoutHandler,
} from '../src/controllers/auth.controller.js';
import {
  getClearSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '../src/services/authService.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const VALID_TOKEN = 'a'.repeat(64);

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    clearedCookie: null,
    clearCookie(name, options) {
      this.clearedCookie = { name, options };
      return this;
    },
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

async function callLogout(handler, cookie) {
  const response = createResponse();
  const errors = [];
  await handler(
    { headers: { cookie } },
    response,
    (error) => errors.push(error)
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(response.clearedCookie, {
    name: SESSION_COOKIE_NAME,
    options: getClearSessionCookieOptions(),
  });
  return response;
}

test('logout confirms a successfully revoked session and clears its cookie', async () => {
  const revokedTokens = [];
  const handler = createLogoutHandler({
    getDatabaseStatus: () => 'connected',
    revokeSessionByToken: async (token) => {
      revokedTokens.push(token);
      return true;
    },
  });

  const response = await callLogout(handler, `${SESSION_COOKIE_NAME}=${VALID_TOKEN}`);

  assert.deepEqual(revokedTokens, [VALID_TOKEN]);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, {
    success: true,
    revocationConfirmed: true,
    sessionRevoked: true,
    message: 'Logged out successfully.',
  });
});

test('logout reports an unavailable database without claiming revocation', async () => {
  let revokeCalled = false;
  const handler = createLogoutHandler({
    getDatabaseStatus: () => 'disconnected',
    revokeSessionByToken: async () => {
      revokeCalled = true;
      return true;
    },
  });

  const response = await callLogout(handler, `${SESSION_COOKIE_NAME}=${VALID_TOKEN}`);

  assert.equal(revokeCalled, false);
  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, {
    success: false,
    revocationConfirmed: false,
    sessionRevoked: false,
    message: 'Server session revocation could not be confirmed.',
  });
});

test('logout treats missing, invalid, and already inactive sessions as confirmed no-ops', async () => {
  let revokeCalled = false;
  const handler = createLogoutHandler({
    getDatabaseStatus: () => 'connected',
    revokeSessionByToken: async () => {
      revokeCalled = true;
      return false;
    },
  });

  for (const cookie of [
    undefined,
    `${SESSION_COOKIE_NAME}=not-a-session-token`,
    `${SESSION_COOKIE_NAME}=${VALID_TOKEN}`,
  ]) {
    const response = await callLogout(handler, cookie);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.revocationConfirmed, true);
    assert.equal(response.body.sessionRevoked, false);
    assert.equal(response.body.message, 'No active server session was found.');
  }
  assert.equal(revokeCalled, true);
});

test('logout forwards unexpected revocation errors after clearing the cookie', async () => {
  const failure = new Error('private database details');
  const response = createResponse();
  const handler = createLogoutHandler({
    getDatabaseStatus: () => 'connected',
    revokeSessionByToken: async () => {
      throw failure;
    },
  });

  await handler(
    { headers: { cookie: `${SESSION_COOKIE_NAME}=${VALID_TOKEN}` } },
    response,
    (error) => errorHandler(error, {}, response, () => {})
  );

  assert.deepEqual(response.clearedCookie, {
    name: SESSION_COOKIE_NAME,
    options: getClearSessionCookieOptions(),
  });
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, {
    success: false,
    message: 'An unexpected server error occurred.',
  });
  assert.equal(response.body.message.includes(failure.message), false);
});
