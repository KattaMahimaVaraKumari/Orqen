import './config/env.js';
import app from './app.js';
import mongoose from 'mongoose';
import { connectDB, startDatabaseReconnect } from './config/db.js';
import { interruptStaleRuns, startStaleRunRecovery } from './services/executionEngine.js';
import { ensureWorkflowGraphs, migrateUntouchedDefaultConditions, seedWorkflowsIfEmpty } from './services/seedWorkflows.js';
import { initializeDemoLimits } from './services/demoLimits.js';

const PORT = process.env.PORT || 5000;

async function initializeDatabase() {
  try {
    await seedWorkflowsIfEmpty();
    await ensureWorkflowGraphs();
    await migrateUntouchedDefaultConditions();
    await initializeDemoLimits();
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

const dbConnected = await connectDB();
if (dbConnected) {
  await initializeDatabase();
}

const stopDatabaseReconnect = dbConnected
  ? () => {}
  : startDatabaseReconnect({
      onConnected: async () => {
        console.log('[Database] Connection restored; initializing workflows and recovering unfinished runs.');
        await initializeDatabase();
      },
    });
const stopStaleRunRecovery = startStaleRunRecovery();
const stopBackgroundWork = () => {
  stopDatabaseReconnect();
  stopStaleRunRecovery();
};
const server = app.listen(PORT, () => {
  console.log(`[Orqen Server] Ready and listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  console.log(`[Orqen Server] Health check available at: http://localhost:${PORT}/api/health`);
});

server.on('close', stopBackgroundWork);
server.on('error', (err) => {
  stopBackgroundWork();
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

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  stopBackgroundWork();
  server.close((err) => {
    if (err) {
      console.error(`[Server] Could not close HTTP server: ${err.message}`);
      process.exitCode = 1;
    }
    mongoose.disconnect()
      .then(() => {
        if (!err) process.exitCode = signal === 'SIGINT' ? 130 : 143;
      })
      .catch((disconnectError) => {
        console.error(`[Database] Could not close MongoDB connection: ${disconnectError.message}`);
        process.exitCode = 1;
      });
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (err) => {
  console.error(`[Orqen Server Error]: ${err.message}`);
});

export default server;
