import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';

process.env.DEMO_MODE = 'false';

const { default: app } = await import('../src/app.js');

test('workflow list reports a safe unavailable message while MongoDB is disconnected', async () => {
  await mongoose.disconnect();
  const server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/workflows`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.deepEqual(body, {
      success: false,
      message: 'Database is unavailable',
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('unexpected 503 errors remain sanitized', async () => {
  const express = (await import('express')).default;
  const { errorHandler } = await import('../src/middleware/errorHandler.js');
  const testApp = express();
  testApp.get('/', (_req, res, next) => {
    res.status(503);
    next(new Error('internal infrastructure detail'));
  });
  testApp.use(errorHandler);

  const server = testApp.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.deepEqual(body, {
      success: false,
      message: 'An unexpected server error occurred.',
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
