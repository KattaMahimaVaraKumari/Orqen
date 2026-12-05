import assert from 'node:assert/strict';
import test from 'node:test';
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
  const stop = startDatabaseReconnect({
    initialDelayMs: 5,
    maxDelayMs: 10,
    connect: async () => {
      activeAttempts += 1;
      maximumActiveAttempts = Math.max(maximumActiveAttempts, activeAttempts);
      attempts += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeAttempts -= 1;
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
  } finally {
    stop();
  }
});

test('database reconnect loops are singleton and stop clears pending retries', async () => {
  let attempts = 0;
  const options = {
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
  stop();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(attempts, 0);
});

test('stopping database reconnect during an active attempt prevents initialization and rescheduling', async () => {
  let releaseConnect;
  let attempts = 0;
  let initializationCount = 0;
  const connectGate = new Promise((resolve) => {
    releaseConnect = resolve;
  });
  const stop = startDatabaseReconnect({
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
});
