import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import mongoose from 'mongoose';

process.env.DEMO_MODE = 'false';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_auth_api_test_${process.pid}`;

const [
  { default: app },
  { default: User },
  { default: Session },
  { requireAuth },
  { hashSessionToken, SESSION_COOKIE_NAME },
] = await Promise.all([
  import('../src/app.js'),
  import('../src/models/user.model.js'),
  import('../src/models/session.model.js'),
  import('../src/middleware/requireAuth.js'),
  import('../src/services/authService.js'),
]);

const VITE_ORIGIN = 'http://localhost:5173';

function extractSessionCookie(response) {
  const setCookieHeader = response.headers.get('set-cookie');
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  return {
    rawHeader: setCookieHeader,
    token: match ? match[1] : null,
    cookiePair: match ? `${SESSION_COOKIE_NAME}=${match[1]}` : null,
  };
}

async function apiRequest(baseUrl, path, { method = 'GET', body, cookie, origin = VITE_ORIGIN, headers = {} } = {}) {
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
  return { response, data, cookieInfo: extractSessionCookie(response) };
}

test('auth APIs enforce signup, login, logout, /me, CSRF, validation, no secret leakage, and rate limits', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([User.syncIndexes(), Session.syncIndexes()]);

  const server = app.listen(0);
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    // 1. CSRF checks on state-changing auth routes (run before consuming rate limits)
    const missingOrigin = await apiRequest(baseUrl, '/auth/login', {
      method: 'POST',
      origin: null,
      body: { email: 'alice@example.com', password: 'Password123!' },
    });
    assert.equal(missingOrigin.response.status, 403);

    const evilOrigin = await apiRequest(baseUrl, '/auth/signup', {
      method: 'POST',
      origin: 'https://evil.example',
      body: { name: 'Eve', email: 'eve@example.com', password: 'Password123!' },
    });
    assert.equal(evilOrigin.response.status, 403);

    const nullOrigin = await apiRequest(baseUrl, '/auth/logout', {
      method: 'POST',
      origin: 'null',
    });
    assert.equal(nullOrigin.response.status, 403);

    const badReferer = await apiRequest(baseUrl, '/auth/login', {
      method: 'POST',
      origin: null,
      headers: { Referer: 'https://evil.example/phish' },
      body: { email: 'alice@example.com', password: 'Password123!' },
    });
    assert.equal(badReferer.response.status, 403);

    // 2. Successful signup sets HTTP-only SameSite=Lax cookie and never leaks secrets
    const signupRes = await apiRequest(baseUrl, '/auth/signup', {
      method: 'POST',
      body: {
        name: '  Alice Developer  ',
        email: '  Alice@Example.COM ',
        password: 'CorrectPassword123!',
      },
    });
    assert.equal(signupRes.response.status, 201);
    assert.equal(signupRes.data.success, true);
    assert.equal(signupRes.data.user.name, 'Alice Developer');
    assert.equal(signupRes.data.user.email, 'alice@example.com');
    assert.equal('passwordHash' in signupRes.data.user, false);
    assert.ok(signupRes.cookieInfo?.token);
    assert.match(signupRes.cookieInfo.token, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(signupRes.data).includes(signupRes.cookieInfo.token), false);
    assert.match(signupRes.cookieInfo.rawHeader, /HttpOnly/i);
    assert.match(signupRes.cookieInfo.rawHeader, /SameSite=Lax/i);
    assert.match(signupRes.cookieInfo.rawHeader, /Max-Age=604800/i);

    const storedUser = await User.findById(signupRes.data.user.id).select('+passwordHash');
    assert.ok(storedUser.passwordHash.startsWith('$argon2id$'));
    const storedSession = await Session.findById(hashSessionToken(signupRes.cookieInfo.token));
    assert.ok(storedSession);

    // 3. Duplicate email signup returns 409 safely
    const dupRes = await apiRequest(baseUrl, '/auth/signup', {
      method: 'POST',
      body: {
        name: 'Alice Clone',
        email: 'ALICE@example.com',
        password: 'AnotherPassword123!',
      },
    });
    assert.equal(dupRes.response.status, 409);
    assert.equal(dupRes.cookieInfo?.token || null, null);

    // 4. Protected /api/auth/me validates session and rejects missing/invalid/expired
    const meValid = await apiRequest(baseUrl, '/auth/me', {
      cookie: signupRes.cookieInfo.cookiePair,
    });
    assert.equal(meValid.response.status, 200);
    assert.equal(meValid.data.user.email, 'alice@example.com');
    assert.equal('passwordHash' in meValid.data.user, false);

    const meMissing = await apiRequest(baseUrl, '/auth/me');
    assert.equal(meMissing.response.status, 401);

    const meInvalid = await apiRequest(baseUrl, '/auth/me', {
      cookie: `${SESSION_COOKIE_NAME}=not-a-valid-token`,
    });
    assert.equal(meInvalid.response.status, 401);

    // Simulate expired session in MongoDB (before TTL sweep deletes it)
    await Session.updateOne(
      { _id: hashSessionToken(signupRes.cookieInfo.token) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const meExpired = await apiRequest(baseUrl, '/auth/me', {
      cookie: signupRes.cookieInfo.cookiePair,
    });
    assert.equal(meExpired.response.status, 401);

    // 5. Login rejects unknown email & wrong password identically, succeeds with valid credentials
    const wrongPassword = await apiRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'WrongPassword!' },
    });
    const unknownEmail = await apiRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'nobody@example.com', password: 'WrongPassword!' },
    });
    assert.equal(wrongPassword.response.status, 401);
    assert.equal(unknownEmail.response.status, 401);
    assert.equal(wrongPassword.data.message, 'Invalid email or password.');
    assert.equal(unknownEmail.data.message, wrongPassword.data.message);

    // Referer-only (no Origin) matching Vite dev origin works cleanly
    const loginRes = await apiRequest(baseUrl, '/auth/login', {
      method: 'POST',
      origin: null,
      headers: { Referer: `${VITE_ORIGIN}/login` },
      body: { email: 'ALICE@example.com', password: 'CorrectPassword123!' },
    });
    assert.equal(loginRes.response.status, 200);
    assert.equal(loginRes.data.user.email, 'alice@example.com');
    assert.ok(loginRes.cookieInfo?.token);
    assert.equal(JSON.stringify(loginRes.data).includes(loginRes.cookieInfo.token), false);

    // 6. Logout revokes session in MongoDB, clears cookie, and handles missing/invalid sessions
    const logoutRes = await apiRequest(baseUrl, '/auth/logout', {
      method: 'POST',
      cookie: loginRes.cookieInfo.cookiePair,
    });
    assert.equal(logoutRes.response.status, 200);
    assert.match(logoutRes.cookieInfo.rawHeader, new RegExp(`${SESSION_COOKIE_NAME}=;`));
    assert.match(logoutRes.cookieInfo.rawHeader, /HttpOnly/i);
    assert.match(logoutRes.cookieInfo.rawHeader, /SameSite=Lax/i);

    const revokedSession = await Session.findById(hashSessionToken(loginRes.cookieInfo.token));
    assert.equal(revokedSession, null);

    const meAfterLogout = await apiRequest(baseUrl, '/auth/me', {
      cookie: loginRes.cookieInfo.cookiePair,
    });
    assert.equal(meAfterLogout.response.status, 401);

    const logoutNoCookie = await apiRequest(baseUrl, '/auth/logout', {
      method: 'POST',
    });
    assert.equal(logoutNoCookie.response.status, 200);

    // 7. Rate limit enforcement: signup (5/15m) & login (10/15m)
    // Signup has used 2 attempts so far (alice, dup); attempts 3..5 reach limit, 6th returns 429.
    for (let attempt = 3; attempt <= 5; attempt += 1) {
      const res = await apiRequest(baseUrl, '/auth/signup', {
        method: 'POST',
        body: { name: 'Bad', email: 'bad-email', password: 'short' },
      });
      assert.equal(res.response.status, 400);
    }
    const signupLimited = await apiRequest(baseUrl, '/auth/signup', {
      method: 'POST',
      body: { name: 'Sixth', email: 'sixth@example.com', password: 'Password123!' },
    });
    assert.equal(signupLimited.response.status, 429);
    assert.ok(signupLimited.response.headers.get('retry-after'));

    // Login has used 3 attempts so far (wrong, unknown, valid); attempts 4..10 reach limit, 11th returns 429.
    for (let attempt = 4; attempt <= 10; attempt += 1) {
      const res = await apiRequest(baseUrl, '/auth/login', {
        method: 'POST',
        body: { email: 'alice@example.com', password: 'WrongPassword!' },
      });
      assert.equal(res.response.status, 401);
    }
    const loginLimited = await apiRequest(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'nobody@example.com', password: 'WrongPassword!' },
    });
    assert.equal(loginLimited.response.status, 429);
    assert.equal(loginLimited.data.message, 'Too many login attempts. Please try again later.');
  } finally {
    await mongoose.connection.dropDatabase();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
});

test('requireAuth returns 503 when MongoDB is disconnected', async () => {
  await mongoose.disconnect();
  let statusCode = null;
  let body = null;
  let nextCalled = false;

  const req = { headers: { cookie: `${SESSION_COOKIE_NAME}=${'a'.repeat(64)}` } };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  await requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 503);
  assert.deepEqual(body, {
    success: false,
    message: 'Database is unavailable',
  });
});
