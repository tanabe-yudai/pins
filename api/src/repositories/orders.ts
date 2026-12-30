/**
 * Database access for orders and their status history.
 * Every function takes the tenant ID: an order of another tenant does not exist for the caller.
 */
import { PoolClient } from 'pg';
import pool, { withTransaction } from '../config/database';
import {
  EncryptOrderRequest,
  Order,
  OrderContentsRequest,
  OrderWithHistory,
  StatusHistory,
  UpdateStatusRequest,
} from '../types';

async function addHistory(
  client: PoolClient,
  orderId: number,
  { status, encrypted_data }: UpdateStatusRequest
): Promise<void> {
  await client.query(
    'INSERT INTO status_history (order_id, status, encrypted_data) VALUES ($1, $2, $3)',
    [orderId, status, encrypted_data ?? null]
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
export function createOrder(tenantId: number, order: OrderContentsRequest): Promise<Order> {
  return withTransaction(async client => {
    const result = await client.query<Order>(
      `INSERT INTO orders (tenant_id, encrypted_data, status)
       VALUES ($1, $2, 'pending')
       RETURNING *`,
      [tenantId, order.encrypted_data]
    );
    const created = result.rows[0];
    await addHistory(client, created.id, { status: 'pending' });
    return created;
  });
}

/** Assignments that clear the plaintext columns of an order */
const CLEAR_PLAINTEXT = `customer_name = NULL, address = NULL, lat = NULL, lng = NULL,
         amount = NULL, eta = NULL, duration = NULL, note = NULL`;

/** Replace the contents of an order */
export async function updateOrder(
  tenantId: number,
  id: string,
  order: OrderContentsRequest
): Promise<Order | null> {
  const result = await pool.query<Order>(
    `UPDATE orders
     SET encrypted_data = $1, ${CLEAR_PLAINTEXT}, updated_at = NOW()
     WHERE id = $2 AND tenant_id = $3
     RETURNING *`,
    [order.encrypted_data, id, tenantId]
  );
  return result.rows[0] ?? null;
}

/** IDs of the tenant's orders that still have plaintext, in the order or in its history */
export async function findPlaintextOrderIds(tenantId: number): Promise<number[]> {
  const result = await pool.query<{ id: number }>(
    `SELECT id FROM orders o
     WHERE tenant_id = $1
       AND (encrypted_data IS NULL OR EXISTS (
         SELECT 1 FROM status_history h
         WHERE h.order_id = o.id AND num_nonnulls(h.note, h.received_amount) > 0
       ))
     ORDER BY id`,
    [tenantId]
  );
  return result.rows.map(row => row.id);
}

/**
 * Replace the plaintext of an old order and its history with encrypted data.
 * Contents that are already encrypted are kept, so it is safe to run twice.
 */
export function encryptOrder(
  tenantId: number,
  id: string,
  { encrypted_data, history }: EncryptOrderRequest
): Promise<boolean> {
  return withTransaction(async client => {
    const result = await client.query(
      `UPDATE orders
       SET encrypted_data = COALESCE(encrypted_data, $1), ${CLEAR_PLAINTEXT}
       WHERE id = $2 AND tenant_id = $3`,
      [encrypted_data, id, tenantId]
    );
    if (result.rowCount === 0) return false;

    for (const entry of history) {
      await client.query(
        `UPDATE status_history
         SET encrypted_data = $1, note = NULL, received_amount = NULL
         WHERE id = $2 AND order_id = $3 AND encrypted_data IS NULL`,
        [entry.encrypted_data, entry.id, id]
      );
    }
    return true;
  });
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
    await addHistory(client, updated.id, change);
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
