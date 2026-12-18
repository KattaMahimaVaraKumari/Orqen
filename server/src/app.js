import './config/env.js';
import express from 'express';
import cors from 'cors';
import healthRoutes from './routes/health.routes.js';
import authRoutes from './routes/auth.routes.js';
import workflowRoutes from './routes/workflow.routes.js';
import runRoutes from './routes/run.routes.js';
import {
  CorsConfigurationError,
  getAllowedAppOrigins,
  parseOrigin,
  validateCorsConfiguration,
} from './middleware/csrfOrigin.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import { isDemoMode } from './config/demoMode.js';

const NAMED_PROXY_POLICIES = new Set(['loopback', 'linklocal', 'uniquelocal']);

export function resolveTrustProxy(configured = process.env.TRUST_PROXY) {
  if (configured === undefined || configured === null) return false;
  const normalized = String(configured).trim().toLowerCase();
  if (!normalized || normalized === 'false' || normalized === '0') return false;
  if (normalized === 'true') return 1;
  if (/^\d+$/.test(normalized)) {
    const hops = Number.parseInt(normalized, 10);
    if (hops >= 1 && hops <= 10) return hops;
  }
  if (NAMED_PROXY_POLICIES.has(normalized)) return normalized;
  return false;
}

export { CorsConfigurationError, validateCorsConfiguration };

validateCorsConfiguration();

const app = express();
app.set('trust proxy', resolveTrustProxy());

// CORS configuration (supports single or comma-separated origins matching CSRF checks)
app.use(cors({
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    try {
      const parsedOrigin = parseOrigin(origin);
      callback(null, Boolean(parsedOrigin && getAllowedAppOrigins().has(parsedOrigin)));
    } catch (err) {
      callback(err);
    }
  },
  credentials: true,
}));

// Body parsing middleware
app.use(express.json({ limit: isDemoMode() ? '64kb' : '100kb' }));
app.use(express.urlencoded({ extended: true, limit: isDemoMode() ? '64kb' : '100kb' }));

// Primary API Routes
app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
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
