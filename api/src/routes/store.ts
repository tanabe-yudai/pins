/**
 * The store: what the user may do in it, and its key.
 * The server only knows the ID of the store key. The key itself stays in the browsers.
 */
import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireAdmin } from '../middleware/store';
import { validateKeyId } from '../middleware/validators';
import { findPlaintextOrderIds } from '../repositories/orders';
import { getUseCase } from '../plugin';
import { setKeyId, setUseCase, Store } from '../repositories/store';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/** GET /store - The user's role, the settings of the store, and the orders to encrypt */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { key_id, use_case } = req.store as Store; // set by storeMiddleware
    res.json({
      role: req.role,
      key_id,
      use_case,
      plaintext_order_ids: await findPlaintextOrderIds(use_case),
    });
  })
);

/** PUT /store/key - Register the ID of the store key, once */
router.put(
  '/key',
  requireAdmin,
  validateKeyId,
  asyncHandler(async (req, res) => {
    const { key_id } = req.body;
    if (!(await setKeyId(key_id))) {
      throw new AppError('店舗キーは設定済みです', 409);
    }
    res.json({ key_id });
  })
);

/** PUT /store/use-case - Change what the pins of the store are for */
router.put(
  '/use-case',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const { use_case } = req.body;
    if (!getUseCase(use_case)) {
      throw new AppError('用途の指定が不正です', 400);
    }
    await setUseCase(use_case);
    res.json({ use_case });
  })
);

export default router;
