import { Router, Request, Response } from 'express';
import ordersRouter from './orders';
import geocodeRouter from './geocode';
import { HealthResponse } from '../types';

const router = Router();

/**
 * GET /health
 * Health check endpoint
 */
router.get('/health', (_req: Request, res: Response) => {
  const response: HealthResponse = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: 'connected',
  };
  res.json(response);
});

// Mount routers
router.use('/orders', ordersRouter);
router.use('/geocode', geocodeRouter);

export default router;
