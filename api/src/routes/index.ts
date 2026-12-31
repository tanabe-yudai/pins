import { Router } from 'express';
import authRouter from './auth';
import geocodeRouter from './geocode';
import healthRouter from './health';
import ordersRouter from './orders';

const router = Router();

router.use('/auth', authRouter);
router.use('/health', healthRouter);
router.use('/orders', ordersRouter);
router.use('/geocode', geocodeRouter);

export default router;
