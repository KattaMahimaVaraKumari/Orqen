import './config/env.js';
import app from './app.js';
import { connectDB } from './config/db.js';
import { seedWorkflowsIfEmpty } from './services/seedWorkflows.js';

const PORT = process.env.PORT || 5000;

const dbConnected = await connectDB();
if (dbConnected) {
  try {
    await seedWorkflowsIfEmpty();
  } catch (err) {
    console.warn(`[Database] Workflow seed skipped: ${err.message}`);
  }
}

const server = app.listen(PORT, () => {
  console.log(`[Orqen Server] Ready and listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  console.log(`[Orqen Server] Health check available at: http://localhost:${PORT}/api/health`);
});

process.on('unhandledRejection', (err) => {
  console.error(`[Orqen Server Error]: ${err.message}`);
});

export default server;
