/**
 * Database access for tenants
 */
import pool from '../config/database';
import { Tenant } from '../types';

export async function findTenantBySlug(slug: string): Promise<Tenant | null> {
  const result = await pool.query<Tenant>(
    'SELECT id, slug, display_name, status FROM tenants WHERE slug = $1',
    [slug]
  );
  return result.rows[0] ?? null;
}
