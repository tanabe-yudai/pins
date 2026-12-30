import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireStoreKey } from '../middleware/store';
import {
  validateEncryptedOrder,
  validateEncryption,
  validateId,
  validateStatus,
} from '../middleware/validators';
import * as orders from '../repositories/orders';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/** Return the value, or respond with 404 when the order does not exist */
function orNotFound<T>(value: T | null): T {
  if (value === null) {
    throw new AppError('案件が見つかりません', 404);
  }
  return value;
}

/** GET /orders - All orders, newest first */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await orders.findAllOrders());
  })
);

/** GET /orders/:id - One order with its status history */
router.get(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.findOrderWithHistory(req.params.id)));
  })
);

/** POST /orders - Create an order */
router.post(
  '/',
  requireStoreKey,
  validateEncryptedOrder,
  asyncHandler(async (req, res) => {
    res.status(201).json(await orders.createOrder(req.body));
  })
);

/** PATCH /orders/:id/status - Change the status and record it in the history */
router.patch(
  '/:id/status',
  validateId,
  requireStoreKey,
  validateStatus,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.updateOrderStatus(req.params.id, req.body)));
  })
);

/** PUT /orders/:id - Replace the order contents */
router.put(
  '/:id',
  validateId,
  requireStoreKey,
  validateEncryptedOrder,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.updateOrder(req.params.id, req.body)));
  })
);

/** PUT /orders/:id/encryption - Encrypt an order that was created before encryption */
router.put(
  '/:id/encryption',
  validateId,
  requireStoreKey,
  validateEncryption,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!(await orders.encryptOrder(id, req.body))) {
      throw new AppError('案件が見つかりません', 404);
    }
    res.json({ id: parseInt(id, 10) });
  })
);

/** DELETE /orders/:id - Delete an order and its history */
router.delete(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!(await orders.deleteOrder(id))) {
      throw new AppError('案件が見つかりません', 404);
    }
    res.json({ message: '案件を削除しました', id: parseInt(id, 10) });
  })
);

export default router;
