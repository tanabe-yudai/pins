import { Router } from 'express';
import { requireAdmin, storeMiddleware } from '../middleware/store';
import { plugins } from '../plugin';
import authRouter from './auth';
import geocodeRouter from './geocode';
import healthRouter from './health';
import membersRouter from './members';
import ordersRouter from './orders';
import storeRouter from './store';

const router = Router();

router.use('/auth', authRouter);
router.use('/health', healthRouter);
router.use('/geocode', geocodeRouter);
for (const { routes } of plugins) {
  if (routes) router.use(routes);
}

router.use('/store', storeMiddleware, storeRouter);
router.use('/members', storeMiddleware, requireAdmin, membersRouter);
router.use('/orders', storeMiddleware, ordersRouter);

export default router;
