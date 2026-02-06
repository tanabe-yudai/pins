/**
 * SaaS Admin Routes
 * Tenant management endpoints for SaaS operators
 */
import { Router, Request, Response, NextFunction } from 'express';
import pool from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { Tenant } from '../types';

const router = Router();

/**
 * GET /admin/tenants
 * List all tenants
 */
router.get('/tenants', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query<Tenant>(
      `SELECT id, slug, display_name, schema_name, keycloak_realm, status, settings, created_at, updated_at
       FROM shared.tenants ORDER BY created_at DESC`
    );
    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

/**
 * GET /admin/tenants/:id
 * Get tenant details
 */
router.get('/tenants/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const result = await pool.query<Tenant>(
      `SELECT id, slug, display_name, schema_name, keycloak_realm, status, settings, created_at, updated_at
       FROM shared.tenants WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError('テナントが見つかりません', 404);
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /admin/tenants
 * Create a new tenant (provisions schema + Keycloak realm)
 */
router.post('/tenants', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { slug, display_name, keycloak_realm, admin_email, admin_username } = req.body;

    if (!slug || !display_name) {
      throw new AppError('slug と display_name は必須です', 400);
    }

    // Validate slug format
    if (!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(slug)) {
      throw new AppError('slugは英小文字で始まり、英小文字・数字・ハイフンのみ使用可能です（3-63文字）', 400);
    }

    // Reserved slugs
    const reserved = ['admin', 'api', 'www', 'app', 'mail', 'ftp'];
    if (reserved.includes(slug)) {
      throw new AppError('このslugは予約されています', 400);
    }

    const schemaName = `tenant_${slug.replace(/-/g, '_')}`;
    const realm = keycloak_realm || slug;

    // Check for duplicate
    const existing = await pool.query(
      'SELECT id FROM shared.tenants WHERE slug = $1',
      [slug]
    );
    if (existing.rows.length > 0) {
      throw new AppError('このslugは既に使用されています', 409);
    }

    // 1. Create tenant schema from template
    const { createTenantSchema } = await import('../services/tenantProvisioning');
    await createTenantSchema(schemaName);

    // 2. Register tenant in shared schema
    const result = await pool.query<Tenant>(
      `INSERT INTO shared.tenants (slug, display_name, schema_name, keycloak_realm)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [slug, display_name, schemaName, realm]
    );

    const tenant = result.rows[0];

    // 3. Create Keycloak realm and initial admin (if configured)
    try {
      const { provisionKeycloakRealm } = await import('../services/tenantProvisioning');
      await provisionKeycloakRealm(realm, admin_email, admin_username);
    } catch (kcError) {
      console.warn('Keycloak provisioning skipped or failed:', kcError);
      // Don't fail tenant creation if Keycloak is not available
    }

    res.status(201).json(tenant);
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /admin/tenants/:id
 * Update tenant details
 */
router.put('/tenants/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { display_name, status } = req.body;

    const result = await pool.query<Tenant>(
      `UPDATE shared.tenants
       SET display_name = COALESCE($1, display_name),
           status = COALESCE($2, status),
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [display_name, status, id]
    );

    if (result.rows.length === 0) {
      throw new AppError('テナントが見つかりません', 404);
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /admin/tenants/:id
 * Soft-delete a tenant
 */
router.delete('/tenants/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const result = await pool.query<Tenant>(
      `UPDATE shared.tenants SET status = 'deleted', updated_at = NOW()
       WHERE id = $1 AND status != 'deleted'
       RETURNING *`,
      [id]
    );

    if (result.rows.length === 0) {
      throw new AppError('テナントが見つかりません', 404);
    }

    res.json({ message: 'テナントを削除しました', tenant: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

export default router;
