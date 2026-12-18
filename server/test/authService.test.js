import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

process.env.DEMO_MODE = 'false';
process.env.MONGO_URI = `mongodb://localhost:27017/orqen_auth_service_test_${process.pid}`;

const [
  { default: User },
  { default: Session },
  {
    AuthValidationError,
    SESSION_COOKIE_NAME,
    SESSION_TTL_DAYS,
    SESSION_TTL_MS,
    createSession,
    findSessionByToken,
    generateSessionToken,
    getClearSessionCookieOptions,
    getSessionCookieOptions,
    hashPassword,
    hashSessionToken,
    normalizeEmail,
    revokeAllUserSessions,
    revokeSessionById,
    revokeSessionByToken,
    validateName,
    validatePassword,
    verifyDummyPassword,
    verifyPassword,
  },
] = await Promise.all([
  import('../src/models/user.model.js'),
  import('../src/models/session.model.js'),
  import('../src/services/authService.js'),
]);

test('validates user names, normalizes emails, checks passwords, and builds cookie options', () => {
  assert.equal(validateName('  Ada Lovelace  '), 'Ada Lovelace');
  assert.throws(() => validateName('   '), AuthValidationError);
  assert.throws(() => validateName('a'.repeat(81)), AuthValidationError);

  assert.equal(normalizeEmail('  Alice.Dev@Example.COM '), 'alice.dev@example.com');
  assert.throws(() => normalizeEmail('not-an-email'), AuthValidationError);
  assert.throws(() => normalizeEmail(''), AuthValidationError);

  assert.equal(validatePassword('  correct horse battery  '), '  correct horse battery  ');
  assert.throws(() => validatePassword('short7'), AuthValidationError);
  assert.throws(() => validatePassword('x'.repeat(129)), AuthValidationError);

  assert.equal(SESSION_COOKIE_NAME, 'orqen_session');
  assert.equal(SESSION_TTL_DAYS, 7);
  assert.deepEqual(getSessionCookieOptions({ secure: true }), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: true,
    maxAge: SESSION_TTL_MS,
  });
  assert.deepEqual(getClearSessionCookieOptions({ secure: true }), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: true,
  });
});

test('hashes passwords with Argon2id and safely verifies against hashes', async () => {
  const password = 'orqen-secure-password-42';
  const hashA = await hashPassword(password);
  const hashB = await hashPassword(password);

  assert.ok(hashA.startsWith('$argon2id$'));
  assert.notEqual(hashA, password);
  assert.notEqual(hashA, hashB);

  assert.equal(await verifyPassword(hashA, password), true);
  assert.equal(await verifyPassword(hashA, 'wrong-password'), false);
  assert.equal(await verifyDummyPassword(password), false);
  assert.equal(await verifyPassword('$2b$10$notargon2hash', password), false);
  assert.equal(await verifyPassword('', password), false);
  assert.equal(await verifyPassword(hashA, ''), false);
  assert.equal(await verifyPassword(hashA, null), false);

  await assert.rejects(() => hashPassword('1234567'), AuthValidationError);
});

test('generates and hashes opaque session tokens deterministically', () => {
  const tokenA = generateSessionToken();
  const tokenB = generateSessionToken();

  assert.match(tokenA, /^[a-f0-9]{64}$/);
  assert.match(tokenB, /^[a-f0-9]{64}$/);
  assert.notEqual(tokenA, tokenB);

  const hashA = hashSessionToken(tokenA);
  assert.match(hashA, /^[a-f0-9]{64}$/);
  assert.notEqual(hashA, tokenA);
  assert.equal(hashSessionToken(tokenA), hashA);

  assert.throws(() => hashSessionToken('not-64-hex'), AuthValidationError);
  assert.throws(() => hashSessionToken(''), AuthValidationError);
  assert.throws(() => hashSessionToken(null), AuthValidationError);
});

test('User and Session models enforce field exclusion, uniqueness, TTL index, and lifecycle', async () => {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });

  try {
    await Promise.all([User.syncIndexes(), Session.syncIndexes()]);

    const sessionIndexes = Session.schema.indexes();
    const ttlIndex = sessionIndexes.find(([fields]) => fields.expiresAt === 1);
    assert.ok(ttlIndex);
    assert.equal(ttlIndex[1].expireAfterSeconds, 0);

    const passwordHash = await hashPassword('CorrectHorse99!');
    const alice = await User.create({
      name: 'Alice',
      email: 'Alice@Example.com',
      passwordHash,
    });
    const bob = await User.create({
      name: 'Bob',
      email: 'bob@example.com',
      passwordHash: await hashPassword('AnotherSecure99!'),
    });

    assert.equal(alice.email, 'alice@example.com');
    assert.equal(alice.toJSON().passwordHash, undefined);

    const normalFetch = await User.findById(alice._id);
    assert.equal(normalFetch.passwordHash, undefined);

    const fetchWithHash = await User.findById(alice._id).select('+passwordHash');
    assert.equal(fetchWithHash.passwordHash, passwordHash);
    assert.equal(fetchWithHash.toJSON().passwordHash, undefined);

    await assert.rejects(
      () => User.create({ name: 'Dup', email: 'alice@example.com', passwordHash }),
      (err) => err.code === 11000
    );

    const now = new Date('2026-12-17T12:00:00.000Z');
    const created = await createSession(alice._id, { now });
    assert.match(created.token, /^[a-f0-9]{64}$/);
    assert.equal(created.session.id, hashSessionToken(created.token));
    assert.equal(created.session.expiresAt.getTime(), now.getTime() + SESSION_TTL_MS);

    const storedSession = await Session.findById(created.session.id).lean();
    assert.ok(storedSession);
    assert.notEqual(storedSession._id, created.token);
    assert.equal(JSON.stringify(storedSession).includes(created.token), false);

    const resolved = await findSessionByToken(created.token, {
      now: new Date(now.getTime() + 60_000),
    });
    assert.ok(resolved);
    assert.equal(resolved.sessionId, created.session.id);
    assert.equal(resolved.user.id, alice._id.toString());
    assert.equal(resolved.user.email, 'alice@example.com');
    assert.equal('passwordHash' in resolved.user, false);

    assert.equal(
      await findSessionByToken(created.token, {
        now: new Date(now.getTime() + SESSION_TTL_MS),
      }),
      null
    );
    assert.equal(await findSessionByToken('nonexistent-token'), null);
    assert.equal(await findSessionByToken(''), null);
    await assert.rejects(
      () => findSessionByToken(created.token, { now: new Date('invalid') }),
      AuthValidationError
    );

    const bobSession = await createSession(bob._id, { now });
    const aliceSecondSession = await createSession(alice._id, { now });

    assert.equal(await revokeSessionByToken(created.token), true);
    assert.equal(await revokeSessionByToken(created.token), false);
    assert.equal(await findSessionByToken(created.token, { now }), null);

    assert.equal(await revokeSessionById(aliceSecondSession.session.id), true);
    assert.equal(await findSessionByToken(aliceSecondSession.token, { now }), null);

    await createSession(alice._id, { now });
    await createSession(alice._id, { now });
    const revokedCount = await revokeAllUserSessions(alice._id);
    assert.equal(revokedCount, 2);

    const bobStillActive = await findSessionByToken(bobSession.token, { now });
    assert.ok(bobStillActive);
    assert.equal(bobStillActive.user.id, bob._id.toString());
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
