import { Router, Request, Response, NextFunction } from 'express';
import { tenantQuery, withTenantTransaction } from '../config/tenantDb';
import { AppError } from '../middleware/errorHandler';
import {
  validateEncryptedOrder,
  validateEncryptedStatus,
  validateId,
} from '../middleware/validators';
import {
  EncryptedOrder,
  EncryptedOrderWithHistory,
  EncryptedStatusHistory,
  CreateEncryptedOrderRequest,
  UpdateEncryptedOrderRequest,
  UpdateEncryptedStatusRequest,
} from '../types';

const router = Router();

/**
 * Ensure tenant schema is available on the request
 */
function requireTenant(req: Request): string {
  if (!req.tenantSchema) {
    throw new AppError('テナント情報が必要です', 400);
  }
  return req.tenantSchema;
}

/**
 * GET /orders
 * Get all orders sorted by creation date (newest first)
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = requireTenant(req);
    const result = await tenantQuery<EncryptedOrder>(
      schema,
      'SELECT * FROM orders ORDER BY created_at DESC'
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /orders/:id
 * Get single order with status history
 */
router.get('/:id', validateId, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = requireTenant(req);
    const { id } = req.params;

    const result = await tenantQuery<EncryptedOrder>(
      schema,
      'SELECT * FROM orders WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError('案件が見つかりません', 404);
    }

    const historyResult = await tenantQuery<EncryptedStatusHistory>(
      schema,
      'SELECT * FROM status_history WHERE order_id = $1 ORDER BY changed_at DESC',
      [id]
    );

    const orderWithHistory: EncryptedOrderWithHistory = {
      ...result.rows[0],
      history: historyResult.rows,
    };

    res.json(orderWithHistory);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /orders
 * Create a new order (encrypted fields from client)
 */
router.post('/', validateEncryptedOrder, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = requireTenant(req);
    const {
      customer_name_encrypted, address_encrypted,
      lat_encrypted, lng_encrypted, amount_encrypted,
      encryption_iv, encryption_key_version,
      eta, duration, note,
    } = req.body as CreateEncryptedOrderRequest;

    const result = await withTenantTransaction<EncryptedOrder>(schema, async (client) => {
      const orderResult = await client.query<EncryptedOrder>(
        `INSERT INTO orders (
          customer_name_encrypted, address_encrypted,
          lat_encrypted, lng_encrypted, amount_encrypted,
          encryption_iv, encryption_key_version,
          eta, duration, note, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
        RETURNING *`,
        [
          customer_name_encrypted ?? null,
          address_encrypted,
          lat_encrypted,
          lng_encrypted,
          amount_encrypted ?? null,
          encryption_iv,
          encryption_key_version || 1,
          eta ?? null,
          duration ?? null,
          note ?? null,
        ]
      );

      const order = orderResult.rows[0];

      // Record initial status
      await client.query(
        `INSERT INTO status_history (order_id, status, note)
         VALUES ($1, 'pending', 'Order created')`,
        [order.id]
      );

      return order;
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /orders/:id/status
 * Update order status with transaction
 */
router.patch(
  '/:id/status',
  validateId,
  validateEncryptedStatus,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = requireTenant(req);
      const { id } = req.params;
      const { status, note, received_amount_encrypted, encryption_iv } =
        req.body as UpdateEncryptedStatusRequest;

      const result = await withTenantTransaction<EncryptedOrder>(schema, async (client) => {
        const orderResult = await client.query<EncryptedOrder>(
          `UPDATE orders SET status = $1, updated_at = NOW()
           WHERE id = $2
           RETURNING *`,
          [status, id]
        );

        if (orderResult.rows.length === 0) {
          throw new AppError('案件が見つかりません', 404);
        }

        await client.query(
          `INSERT INTO status_history (order_id, status, note, received_amount_encrypted, encryption_iv)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            id,
            status,
            note || `Status changed to ${status}`,
            received_amount_encrypted ?? null,
            encryption_iv ?? null,
          ]
        );

        return orderResult.rows[0];
      });

      res.json(result);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /orders/:id
 * Update order fields (encrypted fields from client)
 */
router.put('/:id', validateId, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = requireTenant(req);
    const { id } = req.params;
    const {
      customer_name_encrypted, address_encrypted,
      lat_encrypted, lng_encrypted, amount_encrypted,
      encryption_iv, eta, duration, note,
    } = req.body as UpdateEncryptedOrderRequest;

    const result = await tenantQuery<EncryptedOrder>(
      schema,
      `UPDATE orders
       SET customer_name_encrypted = COALESCE($1, customer_name_encrypted),
           address_encrypted = COALESCE($2, address_encrypted),
           lat_encrypted = COALESCE($3, lat_encrypted),
           lng_encrypted = COALESCE($4, lng_encrypted),
           amount_encrypted = COALESCE($5, amount_encrypted),
           encryption_iv = COALESCE($6, encryption_iv),
           eta = COALESCE($7, eta),
           duration = COALESCE($8, duration),
           note = COALESCE($9, note),
           updated_at = NOW()
       WHERE id = $10
       RETURNING *`,
      [
        customer_name_encrypted, address_encrypted,
        lat_encrypted, lng_encrypted, amount_encrypted,
        encryption_iv, eta, duration, note, id,
      ]
    );

    if (result.rows.length === 0) {
      throw new AppError('案件が見つかりません', 404);
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /orders/:id
 * Delete an order (cascade deletes status_history)
 */
router.delete('/:id', validateId, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = requireTenant(req);
    const { id } = req.params;

    const result = await tenantQuery<EncryptedOrder>(
      schema,
      'DELETE FROM orders WHERE id = $1 RETURNING *',
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError('案件が見つかりません', 404);
    }

    res.json({ message: '案件を削除しました', id: parseInt(id, 10) });
  } catch (error) {
    next(error);
  }
});

export default router;
