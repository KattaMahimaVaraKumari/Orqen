import express from 'express';
import { getDatabaseStatus } from '../config/db.js';

const router = express.Router();

/**
 * @route   GET /api/health
 * @desc    System and database health telemetry (No secret leakage)
 * @access  Public
 */
router.get('/', (req, res) => {
  const dbStatus = getDatabaseStatus();

  res.status(200).json({
    status: 'healthy',
    service: 'orqen-api',
    uptime: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
    api: {
      status: 'operational',
      environment: process.env.NODE_ENV || 'development',
    },
    database: {
      status: dbStatus,
      connected: dbStatus === 'connected',
    },
  });
});

export default router;
