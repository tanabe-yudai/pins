/**
 * Encryption Routes
 * The server only knows the ID of the store key. The key itself stays in the browsers.
 */
import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireAdmin, requireTenant } from '../middleware/tenant';
import { validateKeyId } from '../middleware/validators';
import { findPlaintextOrderIds } from '../repositories/orders';
import { setKeyId } from '../repositories/tenants';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/** GET /encryption - ID of the store key, and the orders that are not encrypted yet */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tenant = requireTenant(req);
    res.json({
      key_id: tenant.key_id,
      plaintext_order_ids: await findPlaintextOrderIds(tenant.id),
    });
  })
);

/** PUT /encryption - Register the ID of the store key, once */
router.put(
  '/',
  requireAdmin,
  validateKeyId,
  asyncHandler(async (req, res) => {
    const { key_id } = req.body;
    if (!(await setKeyId(requireTenant(req).id, key_id))) {
      throw new AppError('店舗キーは設定済みです', 409);
    }
    res.json({ key_id });
  })
);

export default router;
