import { Router, Request, Response } from 'express';
import ordersRouter from './orders';
import geocodeRouter from './geocode';
import pool from '../config/database';
import { HealthResponse } from '../types';

const router = Router();

/**
 * GET /health
 * Health check endpoint with actual database connectivity verification
 */
router.get('/health', async (_req: Request, res: Response) => {
  try {
    // Verify database connectivity with a simple query
    await pool.query('SELECT 1');

    const response: HealthResponse = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: 'connected',
    };
    res.json(response);
  } catch {
    const response: HealthResponse = {
      status: 'error',
      timestamp: new Date().toISOString(),
      database: 'disconnected',
    };
    res.status(503).json(response);
  }
});

// Mount routers
router.use('/orders', ordersRouter);
router.use('/geocode', geocodeRouter);

export default router;
