import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';
import { connectDB, startDatabaseReconnect } from '../src/config/db.js';

process.env.DEMO_MODE = 'false';

async function waitFor(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail('Timed out waiting for database reconnection');
}

function createConnection(readyState = 0) {
  const connection = new EventEmitter();
  connection.readyState = readyState;
  return connection;
}

test('connectDB shares an in-flight connection attempt', async () => {
  const originalConnect = mongoose.connect;
  const originalWarn = console.warn;
  let releaseConnect;
  let connectCalls = 0;
  const connectGate = new Promise((resolve) => {
    releaseConnect = resolve;
  });
  mongoose.connect = async () => {
    connectCalls += 1;
    await connectGate;
    throw new Error('test connection failure');
  };
  console.warn = () => {};

  try {
    const firstAttempt = connectDB();
    const secondAttempt = connectDB();
    assert.equal(connectCalls, 1);
    releaseConnect();
    assert.deepEqual(await Promise.all([firstAttempt, secondAttempt]), [false, false]);
    assert.equal(connectCalls, 1);
  } finally {
    releaseConnect();
    mongoose.connect = originalConnect;
    console.warn = originalWarn;
  }
});

test('database reconnect retries an initial failure and initializes recovery once connected', async () => {
  let attempts = 0;
  let initializationCount = 0;
  let activeAttempts = 0;
  let maximumActiveAttempts = 0;
  const connection = createConnection();
  const stop = startDatabaseReconnect({
    connection,
    initialDelayMs: 5,
    maxDelayMs: 10,
    connect: async () => {
      activeAttempts += 1;
      maximumActiveAttempts = Math.max(maximumActiveAttempts, activeAttempts);
      attempts += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeAttempts -= 1;
      if (attempts > 1) connection.readyState = 1;
      return attempts > 1;
    },
    onConnected: async () => {
      initializationCount += 1;
    },
    logger: { error() {} },
  });

  try {
    await waitFor(() => initializationCount === 1);
    assert.ok(attempts >= 2);
    assert.equal(maximumActiveAttempts, 1);
    assert.equal(initializationCount, 1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(initializationCount, 1);
    assert.equal(connection.listenerCount('disconnected'), 1);
  } finally {
    stop();
  }
});

test('database reconnects after an established connection is disconnected', async () => {
  const connection = createConnection(1);
  let attempts = 0;
  let initializationCount = 0;
  const stop = startDatabaseReconnect({
    connection,
    initialDelayMs: 5,
    connect: async () => {
      attempts += 1;
      connection.readyState = 1;
      return true;
    },
    onConnected: async () => {
      initializationCount += 1;
    },
    logger: { error() {} },
  });

  try {
    connection.readyState = 0;
    connection.emit('disconnected');
    connection.readyState = 0;
    connection.emit('disconnected');
    await waitFor(() => initializationCount === 1);
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.equal(attempts, 1);
    assert.equal(initializationCount, 1);
    assert.equal(connection.listenerCount('disconnected'), 1);
  } finally {
    stop();
  }
});

test('already-reconnected path serializes recovery when another disconnect occurs during initialization', async () => {
  const connection = createConnection(1);
  let initializationCount = 0;
  let activeInitializations = 0;
  let maximumActiveInitializations = 0;
  let releaseFirstInitialization;
  const firstInitializationGate = new Promise((resolve) => {
    releaseFirstInitialization = resolve;
  });
  const stop = startDatabaseReconnect({
    connection,
    initialDelayMs: 5,
    connect: async () => {
      assert.fail('The already-reconnected path must not initiate another connection');
    },
    onConnected: async () => {
      initializationCount += 1;
      activeInitializations += 1;
      maximumActiveInitializations = Math.max(maximumActiveInitializations, activeInitializations);
      if (initializationCount === 1) await firstInitializationGate;
      activeInitializations -= 1;
    },
    logger: { error() {} },
  });

  try {
    connection.readyState = 0;
    connection.emit('disconnected');
    connection.readyState = 1;
    await waitFor(() => initializationCount === 1);

    connection.readyState = 0;
    connection.emit('disconnected');
    connection.readyState = 1;
    releaseFirstInitialization();

    await waitFor(() => initializationCount === 2);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(maximumActiveInitializations, 1);
    assert.equal(initializationCount, 2);
    assert.equal(connection.listenerCount('disconnected'), 1);
  } finally {
    releaseFirstInitialization();
    stop();
  }
});

test('database reconnect attempts never overlap across repeated disconnect events', async () => {
  const connection = createConnection();
  let activeAttempts = 0;
  let maximumActiveAttempts = 0;
  let attempts = 0;
  let releaseAttempt;
  const attemptGate = new Promise((resolve) => {
    releaseAttempt = resolve;
  });
  const stop = startDatabaseReconnect({
    connection,
    initialDelayMs: 5,
    maxDelayMs: 10,
    connect: async () => {
      activeAttempts += 1;
      attempts += 1;
      maximumActiveAttempts = Math.max(maximumActiveAttempts, activeAttempts);
      if (attempts === 1) await attemptGate;
      activeAttempts -= 1;
      return false;
    },
    logger: { error() {} },
  });

  try {
    await waitFor(() => attempts === 1);
    connection.emit('disconnected');
    connection.emit('disconnected');
    await new Promise((resolve) => setTimeout(resolve, 15));
    releaseAttempt();
    await waitFor(() => attempts >= 2);
    assert.equal(maximumActiveAttempts, 1);
  } finally {
    releaseAttempt();
    stop();
  }
});

test('database reconnect loops are singleton and stop clears pending retries', async () => {
  let attempts = 0;
  const connection = createConnection();
  const options = {
    connection,
    initialDelayMs: 100,
    connect: async () => {
      attempts += 1;
      return false;
    },
    logger: { error() {} },
  };
  const stop = startDatabaseReconnect(options);
  const duplicateStop = startDatabaseReconnect({
    ...options,
    connect: async () => {
      assert.fail('A duplicate reconnect loop was started');
    },
  });

  assert.equal(duplicateStop, stop);
  assert.equal(connection.listenerCount('disconnected'), 1);
  stop();
  assert.equal(connection.listenerCount('disconnected'), 0);
  connection.emit('disconnected');
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(attempts, 0);
});

test('stopping database reconnect during an active attempt prevents initialization and rescheduling', async () => {
  let releaseConnect;
  let attempts = 0;
  let initializationCount = 0;
  const connection = createConnection();
  const connectGate = new Promise((resolve) => {
    releaseConnect = resolve;
  });
  const stop = startDatabaseReconnect({
    connection,
    initialDelayMs: 1,
    connect: async () => {
      attempts += 1;
      await connectGate;
      return true;
    },
    onConnected: async () => {
      initializationCount += 1;
    },
    logger: { error() {} },
  });

  await waitFor(() => attempts === 1);
  stop();
  releaseConnect();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(initializationCount, 0);
  assert.equal(attempts, 1);
  assert.equal(connection.listenerCount('disconnected'), 0);
});
