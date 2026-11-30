import './config/env.js';
import app from './app.js';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { interruptStaleRuns, startStaleRunRecovery } from './services/executionEngine.js';
import { ensureWorkflowGraphs, migrateUntouchedDefaultConditions, seedWorkflowsIfEmpty } from './services/seedWorkflows.js';

const PORT = process.env.PORT || 5000;

const dbConnected = await connectDB();
if (dbConnected) {
  try {
    await seedWorkflowsIfEmpty();
    await ensureWorkflowGraphs();
    await migrateUntouchedDefaultConditions();
  } catch (err) {
    console.warn(`[Database] Workflow seed skipped: ${err.message}`);
  }

  try {
    const interrupted = await interruptStaleRuns();
    if (interrupted > 0) {
      console.log(`[Database] Marked ${interrupted} stale run${interrupted === 1 ? '' : 's'} as interrupted.`);
    }
  } catch (err) {
    console.error(`[Database] Startup run recovery failed; the periodic sweep will retry: ${err.message}`);
  }
}

const stopStaleRunRecovery = startStaleRunRecovery();
const server = app.listen(PORT, () => {
  console.log(`[Orqen Server] Ready and listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  console.log(`[Orqen Server] Health check available at: http://localhost:${PORT}/api/health`);
});

server.on('close', stopStaleRunRecovery);
server.on('error', (err) => {
  stopStaleRunRecovery();
  if (err.code === 'EADDRINUSE') {
    console.error(`[Orqen Server Error] Port ${PORT} is already in use. Another Orqen server may already be running.`);
  } else {
    console.error(`[Orqen Server Error] Could not start HTTP server: ${err.message}`);
  }

  mongoose.disconnect()
    .then(() => {
      process.exitCode = 1;
    })
    .catch((disconnectError) => {
      console.error(`[Database] Could not close MongoDB connection: ${disconnectError.message}`);
      process.exitCode = 1;
    });
});

process.on('unhandledRejection', (err) => {
  console.error(`[Orqen Server Error]: ${err.message}`);
});

export default server;
