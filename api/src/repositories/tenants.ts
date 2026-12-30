/**
 * Database access for tenants
 */
import { PoolClient } from 'pg';
import pool, { withTransaction } from '../config/database';
import { Membership, Tenant, TenantStatus, TenantSummary } from '../types';
import { createInvitation } from './invitations';

/**
 * Tenants that a user belongs to, with their role.
 * Operators are administrators of the default tenant without an invitation.
 */
export async function findMemberships(
  db: Pick<PoolClient, 'query'>,
  userId: number,
  isOperator: boolean
): Promise<Membership[]> {
  const result = await db.query<Membership>(
    `SELECT t.id, t.name, t.status, t.is_default, t.key_id,
            CASE WHEN (t.is_default AND $2) OR bool_or(i.role = 'admin')
                 THEN 'admin' ELSE 'member' END AS role
     FROM tenants t LEFT JOIN invitations i ON i.tenant_id = t.id AND i.user_id = $1
     WHERE i.id IS NOT NULL OR (t.is_default AND $2)
     GROUP BY t.id
     ORDER BY t.id`,
    [userId, isOperator]
  );
  return result.rows;
}

/** All tenants with the emails of their invited administrators */
export async function findAllTenants(): Promise<TenantSummary[]> {
  const result = await pool.query<TenantSummary>(
    `SELECT t.id, t.name, t.status, t.is_default,
            COALESCE(array_agg(i.email ORDER BY i.id) FILTER (WHERE i.role = 'admin'), '{}') AS admins
     FROM tenants t LEFT JOIN invitations i ON i.tenant_id = t.id
     GROUP BY t.id
     ORDER BY t.id`
  );
  return result.rows;
}

/** Create a tenant and invite its first administrator */
export function createTenant(
  name: string,
  adminEmail: string,
  createdBy: number
): Promise<{ id: number; name: string }> {
  return withTransaction(async client => {
    const result = await client.query<Tenant>(
      'INSERT INTO tenants (name) VALUES ($1) RETURNING id, name',
      [name]
    );
    const tenant = result.rows[0];
    await createInvitation(tenant.id, adminEmail, 'admin', createdBy, client);
    return tenant;
  });
}

export async function tenantExists(id: number): Promise<boolean> {
  const result = await pool.query('SELECT 1 FROM tenants WHERE id = $1', [id]);
  return result.rows.length > 0;
}

export async function setTenantStatus(id: string, status: TenantStatus): Promise<boolean> {
  const result = await pool.query(
    'UPDATE tenants SET status = $1, updated_at = NOW() WHERE id = $2',
    [status, id]
  );
  return result.rowCount === 1;
}

/** Register the ID of the store key. Returns false if the tenant already has a key */
export async function setKeyId(tenantId: number, keyId: string): Promise<boolean> {
  const result = await pool.query(
    'UPDATE tenants SET key_id = $1, updated_at = NOW() WHERE id = $2 AND key_id IS NULL',
    [keyId, tenantId]
  );
  return result.rowCount === 1;
}
