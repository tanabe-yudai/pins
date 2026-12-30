import { Router } from 'express';
import { requireOperator } from '../middleware/auth';
import { requireAdmin, tenantMiddleware } from '../middleware/tenant';
import authRouter from './auth';
import encryptionRouter from './encryption';
import geocodeRouter from './geocode';
import healthRouter from './health';
import membersRouter from './members';
import ordersRouter from './orders';
import tenantsRouter from './tenants';

const router = Router();

router.use('/auth', authRouter);
router.use('/health', healthRouter);
router.use('/tenants', requireOperator, tenantsRouter);
router.use('/members', tenantMiddleware, requireAdmin, membersRouter);
router.use('/orders', tenantMiddleware, ordersRouter);
router.use('/encryption', tenantMiddleware, encryptionRouter);
router.use('/geocode', geocodeRouter);

export default router;
