/**
 * Database access for tenants
 */
import pool from '../config/database';
import { Tenant } from '../types';

export async function findTenantBySlug(slug: string): Promise<Tenant | null> {
  const result = await pool.query<Tenant>(
    'SELECT id, slug, display_name, status, key_id FROM tenants WHERE slug = $1',
    [slug]
  );
  return result.rows[0] ?? null;
}

/** Register the ID of the store key. Returns false if the tenant already has a key */
export async function setKeyId(tenantId: number, keyId: string): Promise<boolean> {
  const result = await pool.query(
    'UPDATE tenants SET key_id = $1, updated_at = NOW() WHERE id = $2 AND key_id IS NULL',
    [keyId, tenantId]
  );
  return result.rowCount === 1;
}
