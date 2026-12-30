import { Router } from 'express';
import { tenantMiddleware } from '../middleware/tenant';
import authRouter from './auth';
import encryptionRouter from './encryption';
import geocodeRouter from './geocode';
import healthRouter from './health';
import ordersRouter from './orders';

const router = Router();

router.use('/auth', authRouter);
router.use('/health', healthRouter);
router.use('/orders', tenantMiddleware, ordersRouter);
router.use('/encryption', tenantMiddleware, encryptionRouter);
router.use('/geocode', geocodeRouter);

export default router;
