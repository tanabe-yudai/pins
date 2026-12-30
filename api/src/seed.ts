import 'dotenv/config';
import { PoolClient } from 'pg';
import pool from './config/database';
import { OrderStatus } from './types';

interface SeedOrder {
  address: string;
  lat: number;
  lng: number;
  amount: number;
  eta: string;
  duration: number;
  status: OrderStatus;
  note: string;
}

async function seed(): Promise<void> {
  let client: PoolClient | null = null;
  try {
    console.log('Starting seed...');
    client = await pool.connect();

    // Sample orders
    const orders: SeedOrder[] = [
      {
        address: '東京都渋谷区神南1-1-1',
        lat: 35.6627,
        lng: 139.6981,
        amount: 1500,
        eta: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        duration: 15,
        status: 'pending',
        note: 'マンション1階',
      },
      {
        address: '東京都新宿区西新宿2-8-1',
        lat: 35.6896,
        lng: 139.6917,
        amount: 2300,
        eta: new Date(Date.now() + 45 * 60 * 1000).toISOString(),
        duration: 20,
        status: 'delivering',
        note: 'オフィスビル5階受付',
      },
      {
        address: '東京都港区六本木6-10-1',
        lat: 35.6627,
        lng: 139.7302,
        amount: 1800,
        eta: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
        duration: 12,
        status: 'delivered',
        note: '',
      },
    ];

    for (const order of orders) {
      const result = await client.query<{ id: number }>(
        `INSERT INTO orders (tenant_id, address, lat, lng, amount, eta, duration, status, note)
         VALUES ((SELECT id FROM tenants WHERE slug = 'default'), $1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          order.address,
          order.lat,
          order.lng,
          order.amount,
          order.eta,
          order.duration,
          order.status,
          order.note,
        ]
      );

      const orderId = result.rows[0].id;

      // Add status history
      await client.query(
        `INSERT INTO status_history (order_id, status, note)
         VALUES ($1, 'pending', 'Order created')`,
        [orderId]
      );

      if (order.status === 'delivering' || order.status === 'delivered') {
        await client.query(
          `INSERT INTO status_history (order_id, status, note, changed_at)
           VALUES ($1, 'delivering', 'Out for delivery', NOW() - INTERVAL '10 minutes')`,
          [orderId]
        );
      }

      if (order.status === 'delivered') {
        await client.query(
          `INSERT INTO status_history (order_id, status, note, changed_at)
           VALUES ($1, 'delivered', 'Delivered successfully', NOW() - INTERVAL '5 minutes')`,
          [orderId]
        );
      }

      console.log(`Created order ${orderId}: ${order.address}`);
    }

    console.log('Seed completed successfully!');
  } catch (error) {
    console.error('Error seeding database:', error);
    throw error;
  } finally {
    if (client) {
      client.release();
    }
    await pool.end();
  }
}

seed().catch((err: Error) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
