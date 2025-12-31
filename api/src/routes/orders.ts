import { Router, Request, Response, NextFunction } from 'express';
import { PoolClient } from 'pg';
import pool from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { validateOrder, validateStatus, validateId } from '../middleware/validators';
import {
  Order,
  OrderWithHistory,
  StatusHistory,
  CreateOrderRequest,
  UpdateOrderRequest,
  UpdateStatusRequest
} from '../types';

const router = Router();

/**
 * GET /orders
 * Get all orders sorted by creation date (newest first)
 */
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query<Order>(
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
router.get(
  '/:id',
  validateId,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const result = await pool.query<Order>(
        'SELECT * FROM orders WHERE id = $1',
        [id]
      );

      if (result.rows.length === 0) {
        throw new AppError('案件が見つかりません', 404);
      }

      const historyResult = await pool.query<StatusHistory>(
        'SELECT * FROM status_history WHERE order_id = $1 ORDER BY changed_at DESC',
        [id]
      );

      const orderWithHistory: OrderWithHistory = {
        ...result.rows[0],
        history: historyResult.rows
      };

      res.json(orderWithHistory);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /orders
 * Create a new order
 */
router.post(
  '/',
  validateOrder,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { customer_name, address, lat, lng, amount, eta, duration, note } = req.body as CreateOrderRequest;

      const result = await pool.query<Order>(
        `INSERT INTO orders (customer_name, address, lat, lng, amount, eta, duration, note, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
         RETURNING *`,
        [customer_name ?? null, address, lat, lng, amount ?? null, eta ?? null, duration ?? null, note ?? null]
      );

      const order = result.rows[0];

      // Record initial status
      await pool.query(
        `INSERT INTO status_history (order_id, status, note)
         VALUES ($1, 'pending', 'Order created')`,
        [order.id]
      );

      res.status(201).json(order);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /orders/:id/status
 * Update order status with transaction
 */
router.patch(
  '/:id/status',
  validateId,
  validateStatus,
  async (req: Request, res: Response, next: NextFunction) => {
    let client: PoolClient | null = null;
    try {
      const { id } = req.params;
      const { status, note, received_amount } = req.body as UpdateStatusRequest;

      client = await pool.connect();
      await client.query('BEGIN');

      const result = await client.query<Order>(
        `UPDATE orders SET status = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [status, id]
      );

      if (result.rows.length === 0) {
        await client.query('ROLLBACK');
        throw new AppError('案件が見つかりません', 404);
      }

      await client.query(
        `INSERT INTO status_history (order_id, status, note, received_amount)
         VALUES ($1, $2, $3, $4)`,
        [id, status, note || `Status changed to ${status}`, received_amount ?? null]
      );

      await client.query('COMMIT');

      res.json(result.rows[0]);
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK');
      }
      next(error);
    } finally {
      if (client) {
        client.release();
      }
    }
  }
);

/**
 * PUT /orders/:id
 * Update order fields
 */
router.put(
  '/:id',
  validateId,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { customer_name, address, lat, lng, amount, eta, duration, note } = req.body as UpdateOrderRequest;

      const result = await pool.query<Order>(
        `UPDATE orders
         SET customer_name = COALESCE($1, customer_name),
             address = COALESCE($2, address),
             lat = COALESCE($3, lat),
             lng = COALESCE($4, lng),
             amount = COALESCE($5, amount),
             eta = COALESCE($6, eta),
             duration = COALESCE($7, duration),
             note = COALESCE($8, note),
             updated_at = NOW()
         WHERE id = $9
         RETURNING *`,
        [customer_name, address, lat, lng, amount, eta, duration, note, id]
      );

      if (result.rows.length === 0) {
        throw new AppError('案件が見つかりません', 404);
      }

      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /orders/:id
 * Delete an order (cascade deletes status_history)
 */
router.delete(
  '/:id',
  validateId,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      // Foreign key constraint with ON DELETE CASCADE will handle status_history deletion
      const result = await pool.query<Order>(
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
  }
);

export default router;
