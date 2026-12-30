/**
 * Tenants. For operators only. Being an operator gives no access to a tenant's orders.
 */
import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  validateId,
  validateInvitation,
  validateTenantName,
  validateTenantStatus,
} from '../middleware/validators';
import { createInvitation } from '../repositories/invitations';
import * as tenants from '../repositories/tenants';
import { CurrentUser } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/** GET /tenants - All tenants */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json(await tenants.findAllTenants());
  })
);

/** POST /tenants - Create a tenant and invite its first administrator */
router.post(
  '/',
  validateTenantName,
  validateInvitation,
  asyncHandler(async (req, res) => {
    const { name, email } = req.body;
    const { id } = req.user as CurrentUser; // set, because requireOperator has passed
    res.status(201).json(await tenants.createTenant(name, email, id));
  })
);

/** POST /tenants/:id/admins - Invite another administrator, for example after a typo */
router.post(
  '/:id/admins',
  validateId,
  validateInvitation,
  asyncHandler(async (req, res) => {
    const tenantId = parseInt(req.params.id, 10);
    const { id } = req.user as CurrentUser; // set, because requireOperator has passed
    if (!(await tenants.tenantExists(tenantId))) {
      throw new AppError('店舗が見つかりません', 404);
    }
    if (!(await createInvitation(tenantId, req.body.email, 'admin', id))) {
      throw new AppError('このメールアドレスは登録済みです', 409);
    }
    res.status(201).json({ id: tenantId, email: req.body.email });
  })
);

/** PATCH /tenants/:id/status - Suspend or resume a tenant */
router.patch(
  '/:id/status',
  validateId,
  validateTenantStatus,
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!(await tenants.setTenantStatus(req.params.id, status))) {
      throw new AppError('店舗が見つかりません', 404);
    }
    res.json({ id: parseInt(req.params.id, 10), status });
  })
);

export default router;
