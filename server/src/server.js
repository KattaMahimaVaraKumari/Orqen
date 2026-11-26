import dotenv from 'dotenv';
dotenv.config();

import app from './app.js';
import { connectDB } from './config/db.js';

const PORT = process.env.PORT || 5000;

// Initialize database connection
connectDB();

// Start Express server
const server = app.listen(PORT, () => {
  console.log(`[Orqen Server] Ready and listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  console.log(`[Orqen Server] Health check available at: http://localhost:${PORT}/api/health`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err) => {
  console.error(`[Orqen Server Error]: ${err.message}`);
});
