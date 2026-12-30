/**
 * Database access for orders and their status history.
 */
import db, { withTransaction } from '../config/database';
import {
  EncryptOrderRequest,
  Order,
  OrderContentsRequest,
  OrderWithHistory,
  StatusHistory,
  UpdateStatusRequest,
} from '../types';

async function addHistory(
  orderId: number,
  { status, encrypted_data }: UpdateStatusRequest
): Promise<void> {
  await db.query(
    'INSERT INTO status_history (order_id, status, encrypted_data) VALUES ($1, $2, $3)',
    [orderId, status, encrypted_data ?? null]
  );
}

/** All orders, newest first */
export async function findAllOrders(): Promise<Order[]> {
  const result = await db.query<Order>('SELECT * FROM orders ORDER BY created_at DESC');
  return result.rows;
}

/** One order with its status history (newest first), or null if it does not exist */
export async function findOrderWithHistory(id: string): Promise<OrderWithHistory | null> {
  const result = await db.query<Order>('SELECT * FROM orders WHERE id = $1', [id]);
  if (result.rows.length === 0) return null;

  const history = await db.query<StatusHistory>(
    'SELECT * FROM status_history WHERE order_id = $1 ORDER BY changed_at DESC',
    [id]
  );
  return { ...result.rows[0], history: history.rows };
}

/** Create a pending order together with its first history entry */
export function createOrder(order: OrderContentsRequest): Promise<Order> {
  return withTransaction(async () => {
    const result = await db.query<Order>(
      `INSERT INTO orders (encrypted_data, status)
       VALUES ($1, 'pending')
       RETURNING *`,
      [order.encrypted_data]
    );
    const created = result.rows[0];
    await addHistory(created.id, { status: 'pending' });
    return created;
  });
}

/** Assignments that clear the plaintext columns of an order */
const CLEAR_PLAINTEXT = `customer_name = NULL, address = NULL, lat = NULL, lng = NULL,
         amount = NULL, eta = NULL, duration = NULL, note = NULL`;

/** Replace the contents of an order */
export async function updateOrder(id: string, order: OrderContentsRequest): Promise<Order | null> {
  const result = await db.query<Order>(
    `UPDATE orders
     SET encrypted_data = $1, ${CLEAR_PLAINTEXT}, updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [order.encrypted_data, id]
  );
  return result.rows[0] ?? null;
}

/** IDs of the orders that still have plaintext, in the order or in its history */
export async function findPlaintextOrderIds(): Promise<number[]> {
  const result = await db.query<{ id: number }>(
    `SELECT id FROM orders o
     WHERE encrypted_data IS NULL OR EXISTS (
         SELECT 1 FROM status_history h
         WHERE h.order_id = o.id AND num_nonnulls(h.note, h.received_amount) > 0
       )
     ORDER BY id`
  );
  return result.rows.map(row => row.id);
}

/**
 * Replace the plaintext of an old order and its history with encrypted data.
 * Contents that are already encrypted are kept, so it is safe to run twice.
 */
export function encryptOrder(
  id: string,
  { encrypted_data, history }: EncryptOrderRequest
): Promise<boolean> {
  return withTransaction(async () => {
    const result = await db.query(
      `UPDATE orders
       SET encrypted_data = COALESCE(encrypted_data, $1), ${CLEAR_PLAINTEXT}
       WHERE id = $2`,
      [encrypted_data, id]
    );
    if (result.rowCount === 0) return false;

    for (const entry of history) {
      await db.query(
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
export function updateOrderStatus(id: string, change: UpdateStatusRequest): Promise<Order | null> {
  return withTransaction(async () => {
    const result = await db.query<Order>(
      `UPDATE orders SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [change.status, id]
    );
    if (result.rows.length === 0) return null;

    const updated = result.rows[0];
    await addHistory(updated.id, change);
    return updated;
  });
}

/** Delete an order; its history is removed by ON DELETE CASCADE */
export async function deleteOrder(id: string): Promise<boolean> {
  const result = await db.query('DELETE FROM orders WHERE id = $1', [id]);
  return result.rowCount === 1;
}
