/**
 * Orders: the pins of the store, for its use case
 */
import { Request, Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireStoreKey } from '../middleware/store';
import {
  validateEncryptedData,
  validateEncryption,
  validateEntryId,
  validateId,
  validateStatus,
} from '../middleware/validators';
import type { UseCase } from '../plugin';
import * as orders from '../repositories/orders';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

const useCaseOf = (req: Request): UseCase => req.useCase as UseCase; // set by storeMiddleware

/** Return the value, or respond with 404 when the order does not exist */
function orNotFound<T>(value: T | null): T {
  if (value === null) {
    throw new AppError('案件が見つかりません', 404);
  }
  return value;
}

/** GET /orders - All orders, newest first. With their history if ?history=true */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const find =
      req.query.history === 'true' ? orders.findAllOrdersWithHistory : orders.findAllOrders;
    res.json(await find(useCaseOf(req).id));
  })
);

/** GET /orders/:id - One order with its status history */
router.get(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.findOrderWithHistory(useCaseOf(req).id, req.params.id)));
  })
);

/** POST /orders - Create an order */
router.post(
  '/',
  requireStoreKey,
  validateEncryptedData,
  asyncHandler(async (req, res) => {
    res.status(201).json(await orders.createOrder(useCaseOf(req), req.body));
  })
);

/** PATCH /orders/:id/status - Change the status and record it in the history */
router.patch(
  '/:id/status',
  validateId,
  requireStoreKey,
  validateStatus,
  asyncHandler(async (req, res) => {
    res.json(
      orNotFound(await orders.updateOrderStatus(useCaseOf(req).id, req.params.id, req.body))
    );
  })
);

/** PUT /orders/:id - Replace the order contents */
router.put(
  '/:id',
  validateId,
  requireStoreKey,
  validateEncryptedData,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.updateOrder(useCaseOf(req).id, req.params.id, req.body)));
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
    if (!(await orders.encryptOrder(useCaseOf(req).id, id, req.body))) {
      throw new AppError('案件が見つかりません', 404);
    }
    res.json({ id: parseInt(id, 10) });
  })
);

/** PUT /orders/:id/history/:entryId - Correct a history entry */
router.put(
  '/:id/history/:entryId',
  validateId,
  validateEntryId,
  requireStoreKey,
  validateEncryptedData,
  asyncHandler(async (req, res) => {
    const { id, entryId } = req.params;
    if (!(await orders.updateHistoryEntry(useCaseOf(req), id, entryId, req.body.encrypted_data))) {
      throw new AppError('記録が見つかりません', 404);
    }
    res.json({ id: parseInt(entryId, 10) });
  })
);

/** DELETE /orders/:id/history/:entryId - Delete a history entry */
router.delete(
  '/:id/history/:entryId',
  validateId,
  validateEntryId,
  asyncHandler(async (req, res) => {
    const { id, entryId } = req.params;
    if (!(await orders.deleteHistoryEntry(useCaseOf(req), id, entryId))) {
      throw new AppError('記録が見つかりません', 404);
    }
    res.json({ id: parseInt(entryId, 10) });
  })
);

/** DELETE /orders/:id - Delete an order and its history */
router.delete(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!(await orders.deleteOrder(useCaseOf(req).id, id))) {
      throw new AppError('案件が見つかりません', 404);
    }
    res.json({ message: '案件を削除しました', id: parseInt(id, 10) });
  })
);

export default router;
