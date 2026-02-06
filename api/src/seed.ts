import 'dotenv/config';
import { PoolClient } from 'pg';
import pool from './config/database';
import { OrderStatus } from './types';

interface SeedOrder {
  customer_name: string | null;
  address: string;
  lat: number;
  lng: number;
  amount: number;
  eta: string;
  duration: number;
  status: OrderStatus;
  note: string;
}

/**
 * Seed data into a tenant schema
 * Data is stored as plaintext with encryption_iv='PLAINTEXT' marker
 * (will be encrypted on first admin login via client-side batch encryption)
 */
async function seedTenantSchema(client: PoolClient, schema: string): Promise<void> {
  console.log(`Seeding schema: ${schema}`);
  await client.query(`SET search_path TO ${schema}`);

  const orders: SeedOrder[] = [
    {
      customer_name: '田中様',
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
      customer_name: '佐藤様',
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
      customer_name: null,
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
    // Store as plaintext with PLAINTEXT marker (not yet encrypted)
    const result = await client.query<{ id: number }>(
      `INSERT INTO orders (
        customer_name_encrypted, address_encrypted,
        lat_encrypted, lng_encrypted, amount_encrypted,
        encryption_iv, encryption_key_version,
        eta, duration, status, note
      ) VALUES ($1, $2, $3, $4, $5, 'PLAINTEXT', 0, $6, $7, $8, $9)
      RETURNING *`,
      [
        order.customer_name,
        order.address,
        String(order.lat),
        String(order.lng),
        String(order.amount),
        order.eta,
        order.duration,
        order.status,
        order.note,
      ]
    );

    const orderId = result.rows[0].id;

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

    console.log(`  Created order ${orderId}: ${order.address}`);
  }
}

async function seed(): Promise<void> {
  let client: PoolClient | null = null;
  try {
    console.log('Starting seed...');
    client = await pool.connect();

    // Seed legacy public schema (backward compatibility)
    const orders: SeedOrder[] = [
      {
        customer_name: '田中様',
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
        customer_name: '佐藤様',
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
        customer_name: null,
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

    // Insert into public schema (legacy)
    await client.query('SET search_path TO public');
    for (const order of orders) {
      const result = await client.query<{ id: number }>(
        `INSERT INTO orders (customer_name, address, lat, lng, amount, eta, duration, status, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          order.customer_name,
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

      console.log(`Created order ${orderId}: ${order.address} (public schema)`);
    }

    // Seed tenant_default schema if it exists
    const schemaCheck = await client.query(
      `SELECT schema_name FROM information_schema.schemata WHERE schema_name = 'tenant_default'`
    );
    if (schemaCheck.rows.length > 0) {
      await seedTenantSchema(client, 'tenant_default');
    }

    // Seed any registered tenant schemas
    try {
      const tenants = await client.query<{ schema_name: string }>(
        `SELECT schema_name FROM shared.tenants WHERE status = 'active'`
      );
      for (const tenant of tenants.rows) {
        await seedTenantSchema(client, tenant.schema_name);
      }
    } catch {
      // shared schema may not exist yet
      console.log('No shared.tenants table found, skipping tenant schema seeding');
    }

    await client.query('SET search_path TO public');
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
