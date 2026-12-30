/**
 * Database access for orders and their status history.
 * Every function takes the tenant ID: an order of another tenant does not exist for the caller.
 */
import { PoolClient } from 'pg';
import pool, { withTransaction } from '../config/database';
import {
  CreateOrderRequest,
  Order,
  OrderWithHistory,
  StatusHistory,
  UpdateOrderRequest,
  UpdateStatusRequest,
} from '../types';

async function addHistory(
  client: PoolClient,
  orderId: number,
  { status, note, received_amount }: UpdateStatusRequest
): Promise<void> {
  await client.query(
    `INSERT INTO status_history (order_id, status, note, received_amount)
     VALUES ($1, $2, $3, $4)`,
    [orderId, status, note, received_amount ?? null]
  );
}

/** All orders of the tenant, newest first */
export async function findAllOrders(tenantId: number): Promise<Order[]> {
  const result = await pool.query<Order>(
    'SELECT * FROM orders WHERE tenant_id = $1 ORDER BY created_at DESC',
    [tenantId]
  );
  return result.rows;
}

/** One order with its status history (newest first), or null if it does not exist */
export async function findOrderWithHistory(
  tenantId: number,
  id: string
): Promise<OrderWithHistory | null> {
  const result = await pool.query<Order>('SELECT * FROM orders WHERE id = $1 AND tenant_id = $2', [
    id,
    tenantId,
  ]);
  if (result.rows.length === 0) return null;

  const history = await pool.query<StatusHistory>(
    'SELECT * FROM status_history WHERE order_id = $1 ORDER BY changed_at DESC',
    [id]
  );
  return { ...result.rows[0], history: history.rows };
}

/** Create a pending order together with its first history entry */
export function createOrder(tenantId: number, order: CreateOrderRequest): Promise<Order> {
  return withTransaction(async client => {
    const result = await client.query<Order>(
      `INSERT INTO orders (tenant_id, customer_name, address, lat, lng, amount, eta, duration, note, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending')
       RETURNING *`,
      [
        tenantId,
        order.customer_name ?? null,
        order.address,
        order.lat,
        order.lng,
        order.amount ?? null,
        order.eta ?? null,
        order.duration ?? null,
        order.note ?? null,
      ]
    );
    const created = result.rows[0];
    await addHistory(client, created.id, { status: 'pending', note: 'Order created' });
    return created;
  });
}

/** Update the given fields; omitted or null fields keep their value */
export async function updateOrder(
  tenantId: number,
  id: string,
  order: UpdateOrderRequest
): Promise<Order | null> {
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
     WHERE id = $9 AND tenant_id = $10
     RETURNING *`,
    [
      order.customer_name,
      order.address,
      order.lat,
      order.lng,
      order.amount,
      order.eta,
      order.duration,
      order.note,
      id,
      tenantId,
    ]
  );
  return result.rows[0] ?? null;
}

/** Change the status and record it in the history */
export function updateOrderStatus(
  tenantId: number,
  id: string,
  change: UpdateStatusRequest
): Promise<Order | null> {
  return withTransaction(async client => {
    const result = await client.query<Order>(
      `UPDATE orders SET status = $1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING *`,
      [change.status, id, tenantId]
    );
    if (result.rows.length === 0) return null;

    const updated = result.rows[0];
    await addHistory(client, updated.id, {
      ...change,
      note: change.note || `Status changed to ${change.status}`,
    });
    return updated;
  });
}

/** Delete an order; its history is removed by ON DELETE CASCADE */
export async function deleteOrder(tenantId: number, id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM orders WHERE id = $1 AND tenant_id = $2', [
    id,
    tenantId,
  ]);
  return result.rowCount === 1;
}
