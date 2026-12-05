import './config/env.js';
import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/health.routes.js';
import workflowRoutes from './routes/workflow.routes.js';
import runRoutes from './routes/run.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { isDemoMode } from './config/demoMode.js';

const app = express();

// CORS configuration (allow Vite dev client)
const allowedOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
app.use(cors({
  origin: allowedOrigin,
  credentials: true,
}));

// Body parsing middleware
app.use(express.json({ limit: isDemoMode() ? '64kb' : '100kb' }));
app.use(express.urlencoded({ extended: true, limit: isDemoMode() ? '64kb' : '100kb' }));

// Primary API Routes
app.use('/api/health', healthRoutes);
app.use('/api/workflows', workflowRoutes);
app.use('/api/runs', runRoutes);

// Root fallback informational message
app.get('/', (req, res) => {
  res.json({
    service: 'Orqen API Server',
    tagline: 'Your intent. Orchestrated.',
    healthCheck: '/api/health',
  });
});

// 404 Not Found & Error handling
app.use(notFound);
app.use(errorHandler);

export default app;
