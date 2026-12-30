import { Router } from 'express';
import authRouter from './auth';
import geocodeRouter from './geocode';
import healthRouter from './health';
import membersRouter from './members';
import ordersRouter from './orders';

const router = Router();

router.use('/auth', authRouter);
router.use('/health', healthRouter);
router.use('/members', membersRouter);
router.use('/orders', ordersRouter);
router.use('/geocode', geocodeRouter);

export default router;
