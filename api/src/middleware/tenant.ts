/**
 * Tenant Resolution Middleware
 * Extracts tenant from subdomain and attaches to request
 */
import { Request, Response, NextFunction } from 'express';
import pool from '../config/database';
import { Tenant } from '../types';
import { AppError } from './errorHandler';

// Extend Express Request type to include tenant info
declare global {
  namespace Express {
    interface Request {
      tenant?: Tenant;
      tenantSchema?: string;
    }
  }
}

// LRU-like cache for tenant lookups
const tenantCache = new Map<string, { tenant: Tenant; expiresAt: number }>();
const CACHE_TTL_MS = 30_000; // 30 seconds

// Track tenants whose Keycloak client has been verified (once per process)
const keycloakCheckedTenants = new Set<string>();

/**
 * Extract subdomain slug from hostname
 * Examples:
 *   "suzukiya.pindeli.com" → "suzukiya"
 *   "suzukiya.localhost"   → "suzukiya"
 *   "localhost"            → null (no subdomain)
 *   "pindeli.com"          → null (no subdomain)
 */
function extractSlug(hostname: string, baseDomain: string): string | null {
  // Remove port if present
  const host = hostname.split(':')[0];

  // Check if it's a subdomain of the base domain
  const suffix = `.${baseDomain}`;
  if (host.endsWith(suffix)) {
    const slug = host.slice(0, -suffix.length);
    // Ensure it's a single-level subdomain (no dots)
    if (slug && !slug.includes('.')) {
      return slug;
    }
  }

  return null;
}

/**
 * Look up tenant by slug with caching
 */
async function resolveTenant(slug: string): Promise<Tenant | null> {
  // Check cache
  const cached = tenantCache.get(slug);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.tenant;
  }

  // Query database
  const result = await pool.query<Tenant>(
    `SELECT id, slug, display_name, schema_name, keycloak_realm, status, settings, created_at, updated_at
     FROM shared.tenants WHERE slug = $1 AND status = 'active'`,
    [slug]
  );

  if (result.rows.length === 0) {
    // Try auto-provisioning: check if Keycloak realm exists
    const tenant = await autoProvisionTenant(slug);
    if (!tenant) {
      tenantCache.delete(slug);
      return null;
    }
    tenantCache.set(slug, { tenant, expiresAt: Date.now() + CACHE_TTL_MS });
    return tenant;
  }

  const tenant = result.rows[0];

  // Ensure Keycloak client exists (once per process lifetime)
  if (!keycloakCheckedTenants.has(slug)) {
    keycloakCheckedTenants.add(slug);
    try {
      const { ensureKeycloakClient } = await import('../services/tenantProvisioning');
      await ensureKeycloakClient(slug);
    } catch {
      // Non-critical: continue serving the tenant
    }
  }

  tenantCache.set(slug, { tenant, expiresAt: Date.now() + CACHE_TTL_MS });

  return tenant;
}

/**
 * Auto-provision a tenant if a matching Keycloak realm exists
 * Creates DB schema + shared.tenants record on first access
 */
async function autoProvisionTenant(slug: string): Promise<Tenant | null> {
  try {
    const { checkKeycloakRealmExists, createTenantSchema, ensureKeycloakClient } = await import(
      '../services/tenantProvisioning'
    );

    const realmExists = await checkKeycloakRealmExists(slug);
    if (!realmExists) return null;

    const schemaName = `tenant_${slug.replace(/-/g, '_')}`;

    // Create OIDC client in the realm (idempotent: 409 ignored)
    await ensureKeycloakClient(slug);

    // Create schema (idempotent: IF NOT EXISTS)
    await createTenantSchema(schemaName);

    // Insert tenant record (ON CONFLICT for concurrent requests)
    const result = await pool.query<Tenant>(
      `INSERT INTO shared.tenants (slug, display_name, schema_name, keycloak_realm)
       VALUES ($1, $1, $2, $1)
       ON CONFLICT (slug) DO NOTHING
       RETURNING id, slug, display_name, schema_name, keycloak_realm, status, settings, created_at, updated_at`,
      [slug, schemaName]
    );

    if (result.rows.length > 0) {
      console.log(`Auto-provisioned tenant: ${slug}`);
      return result.rows[0];
    }

    // Concurrent insert won — fetch the existing record
    const existing = await pool.query<Tenant>(
      `SELECT id, slug, display_name, schema_name, keycloak_realm, status, settings, created_at, updated_at
       FROM shared.tenants WHERE slug = $1 AND status = 'active'`,
      [slug]
    );
    return existing.rows[0] || null;
  } catch (error) {
    console.error(`Auto-provisioning failed for slug "${slug}":`, error);
    return null;
  }
}

const baseDomain = process.env.BASE_DOMAIN || 'localhost';

// Routes that bypass tenant resolution (SaaS admin, health check)
const TENANT_BYPASS_PREFIXES = ['/api/admin', '/api/health'];

function shouldBypassTenant(path: string): boolean {
  return TENANT_BYPASS_PREFIXES.some(prefix => path.startsWith(prefix));
}

/**
 * Tenant resolution middleware
 * Must be applied before auth middleware
 */
export async function tenantMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  // Skip tenant resolution for admin and health routes
  if (shouldBypassTenant(req.path)) {
    return next();
  }

  const slug = extractSlug(req.hostname, baseDomain);

  if (!slug) {
    return next(new AppError('テナントが指定されていません。サブドメインを確認してください。', 404));
  }

  try {
    const tenant = await resolveTenant(slug);

    if (!tenant) {
      return next(new AppError('テナントが見つかりません', 404));
    }

    req.tenant = tenant;
    req.tenantSchema = tenant.schema_name;
    next();
  } catch (error) {
    next(error);
  }
}

/** Clear tenant cache (for testing or after tenant updates) */
export function clearTenantCache(): void {
  tenantCache.clear();
}

export default tenantMiddleware;
