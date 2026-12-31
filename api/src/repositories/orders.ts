/**
 * Database access for orders and their status history.
 * An order is any pin on the map: what it stands for depends on its use case. Each function
 * only finds the orders of the given use case.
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
import type { UseCase } from '../plugin';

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
export async function findAllOrders(useCase: string): Promise<Order[]> {
  const result = await db.query<Order>(
    'SELECT * FROM orders WHERE use_case = $1 ORDER BY created_at DESC',
    [useCase]
  );
  return result.rows;
}

/** All orders with their history, both newest first */
export async function findAllOrdersWithHistory(useCase: string): Promise<OrderWithHistory[]> {
  const orders = await findAllOrders(useCase);
  const { rows } = await db.query<StatusHistory>(
    'SELECT * FROM status_history WHERE order_id = ANY($1) ORDER BY changed_at DESC',
    [orders.map(order => order.id)]
  );
  const histories = new Map<number, StatusHistory[]>(orders.map(order => [order.id, []]));
  for (const entry of rows) histories.get(entry.order_id)?.push(entry);
  return orders.map(order => ({ ...order, history: histories.get(order.id) ?? [] }));
}

/** One order with its status history (newest first), or null if it does not exist */
export async function findOrderWithHistory(
  useCase: string,
  id: string
): Promise<OrderWithHistory | null> {
  const result = await db.query<Order>('SELECT * FROM orders WHERE id = $1 AND use_case = $2', [
    id,
    useCase,
  ]);
  if (result.rows.length === 0) return null;

  const history = await db.query<StatusHistory>(
    'SELECT * FROM status_history WHERE order_id = $1 ORDER BY changed_at DESC',
    [id]
  );
  return { ...result.rows[0], history: history.rows };
}

/** Create an order in the first status of the use case, together with its first history entry */
export function createOrder(
  { id: useCase, statuses }: UseCase,
  order: OrderContentsRequest
): Promise<Order> {
  return withTransaction(async () => {
    const result = await db.query<Order>(
      `INSERT INTO orders (use_case, encrypted_data, status)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [useCase, order.encrypted_data, statuses[0]]
    );
    const created = result.rows[0];
    await addHistory(created.id, { status: statuses[0] });
    return created;
  });
}

/** Assignments that clear the plaintext columns of an order */
const CLEAR_PLAINTEXT = `customer_name = NULL, address = NULL, lat = NULL, lng = NULL,
         amount = NULL, eta = NULL, duration = NULL, note = NULL`;

/** Replace the contents of an order */
export async function updateOrder(
  useCase: string,
  id: string,
  order: OrderContentsRequest
): Promise<Order | null> {
  const result = await db.query<Order>(
    `UPDATE orders
     SET encrypted_data = $1, ${CLEAR_PLAINTEXT}, updated_at = NOW()
     WHERE id = $2 AND use_case = $3
     RETURNING *`,
    [order.encrypted_data, id, useCase]
  );
  return result.rows[0] ?? null;
}

/** IDs of the orders that still have plaintext, in the order or in its history */
export async function findPlaintextOrderIds(useCase: string): Promise<number[]> {
  const result = await db.query<{ id: number }>(
    `SELECT id FROM orders o
     WHERE use_case = $1 AND (encrypted_data IS NULL OR EXISTS (
         SELECT 1 FROM status_history h
         WHERE h.order_id = o.id AND num_nonnulls(h.note, h.received_amount) > 0
       ))
     ORDER BY id`,
    [useCase]
  );
  return result.rows.map(row => row.id);
}

/**
 * Replace the plaintext of an old order and its history with encrypted data.
 * Contents that are already encrypted are kept, so it is safe to run twice. Only history
 * entries that still hold plaintext are replaced: an entry without contents is not an old one.
 */
export function encryptOrder(
  useCase: string,
  id: string,
  { encrypted_data, history }: EncryptOrderRequest
): Promise<boolean> {
  return withTransaction(async () => {
    const result = await db.query(
      `UPDATE orders
       SET encrypted_data = COALESCE(encrypted_data, $1), ${CLEAR_PLAINTEXT}
       WHERE id = $2 AND use_case = $3`,
      [encrypted_data, id, useCase]
    );
    if (result.rowCount === 0) return false;

    for (const entry of history) {
      await db.query(
        `UPDATE status_history
         SET encrypted_data = $1, note = NULL, received_amount = NULL
         WHERE id = $2 AND order_id = $3 AND encrypted_data IS NULL
           AND num_nonnulls(note, received_amount) > 0`,
        [entry.encrypted_data, entry.id, id]
      );
    }
    return true;
  });
}

/** Change the status and record it in the history */
export function updateOrderStatus(
  useCase: string,
  id: string,
  change: UpdateStatusRequest
): Promise<Order | null> {
  return withTransaction(async () => {
    const result = await db.query<Order>(
      `UPDATE orders SET status = $1, updated_at = NOW()
       WHERE id = $2 AND use_case = $3
       RETURNING *`,
      [change.status, id, useCase]
    );
    if (result.rows.length === 0) return null;

    const updated = result.rows[0];
    await addHistory(updated.id, change);
    return updated;
  });
}

/**
 * Lock an order, so that nobody else changes its history until the end of the transaction
 * @returns false if the order does not exist
 */
async function lockOrder(useCase: UseCase, id: string): Promise<boolean> {
  const { rowCount } = await db.query(
    'SELECT 1 FROM orders WHERE id = $1 AND use_case = $2 FOR UPDATE',
    [id, useCase.id]
  );
  return rowCount === 1;
}

/**
 * Replace the contents of a history entry
 * @returns false if there is no such entry that the use case lets people correct
 */
export function updateHistoryEntry(
  useCase: UseCase,
  id: string,
  entryId: string,
  encryptedData: string
): Promise<boolean> {
  return withTransaction(async () => {
    if (!(await lockOrder(useCase, id))) return false;
    const { rowCount } = await db.query(
      `UPDATE status_history SET encrypted_data = $1, note = NULL, received_amount = NULL
       WHERE id = $2 AND order_id = $3 AND status = ANY($4)`,
      [encryptedData, entryId, id, useCase.editableStatuses ?? []]
    );
    if (rowCount === 0) return false;
    await db.query('UPDATE orders SET updated_at = NOW() WHERE id = $1', [id]);
    return true;
  });
}

/**
 * Delete a history entry. The order goes back to the status of its latest remaining entry.
 * @returns false if there is no such entry that the use case lets people correct
 */
export function deleteHistoryEntry(
  useCase: UseCase,
  id: string,
  entryId: string
): Promise<boolean> {
  return withTransaction(async () => {
    if (!(await lockOrder(useCase, id))) return false;
    const { rowCount } = await db.query(
      'DELETE FROM status_history WHERE id = $1 AND order_id = $2 AND status = ANY($3)',
      [entryId, id, useCase.editableStatuses ?? []]
    );
    if (rowCount === 0) return false;
    await db.query(
      `UPDATE orders
       SET updated_at = NOW(), status = COALESCE(
         (SELECT status FROM status_history WHERE order_id = $1
          ORDER BY changed_at DESC, id DESC LIMIT 1),
         $2
       )
       WHERE id = $1`,
      [id, useCase.statuses[0]]
    );
    return true;
  });
}

/** Delete an order; its history is removed by ON DELETE CASCADE */
export async function deleteOrder(useCase: string, id: string): Promise<boolean> {
  const result = await db.query('DELETE FROM orders WHERE id = $1 AND use_case = $2', [
    id,
    useCase,
  ]);
  return result.rowCount === 1;
}
