import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireTenantId } from '../middleware/tenant';
import { validateOrder, validateStatus, validateId } from '../middleware/validators';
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
  asyncHandler(async (req, res) => {
    res.json(await orders.findAllOrders(requireTenantId(req)));
  })
);

/** GET /orders/:id - One order with its status history */
router.get(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.findOrderWithHistory(requireTenantId(req), req.params.id)));
  })
);

/** POST /orders - Create an order */
router.post(
  '/',
  validateOrder,
  asyncHandler(async (req, res) => {
    res.status(201).json(await orders.createOrder(requireTenantId(req), req.body));
  })
);

/** PATCH /orders/:id/status - Change the status and record it in the history */
router.patch(
  '/:id/status',
  validateId,
  validateStatus,
  asyncHandler(async (req, res) => {
    res.json(
      orNotFound(await orders.updateOrderStatus(requireTenantId(req), req.params.id, req.body))
    );
  })
);

/** PUT /orders/:id - Update order fields */
router.put(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    res.json(orNotFound(await orders.updateOrder(requireTenantId(req), req.params.id, req.body)));
  })
);

/** DELETE /orders/:id - Delete an order and its history */
router.delete(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    if (!(await orders.deleteOrder(requireTenantId(req), id))) {
      throw new AppError('案件が見つかりません', 404);
    }
    res.json({ message: '案件を削除しました', id: parseInt(id, 10) });
  })
);

export default router;
