import { Router } from 'express';
import pool from '../config/database';
import { asyncHandler } from '../utils/asyncHandler';
import { HealthResponse } from '../types';

const router = Router();

/** GET /health - Health check that verifies database connectivity */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const connected = await pool.query('SELECT 1').then(
      () => true,
      () => false
    );

    const response: HealthResponse = {
      status: connected ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      database: connected ? 'connected' : 'disconnected',
    };
    res.status(connected ? 200 : 503).json(response);
  })
);

export default router;
