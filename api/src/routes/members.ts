/**
 * Members: who is invited to the app. For administrators only.
 */
import { Router } from 'express';
import { env } from '../config/env';
import { requireAdmin } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateId, validateInvitation } from '../middleware/validators';
import * as invitations from '../repositories/invitations';
import { CurrentUser } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(requireAdmin);

/** GET /members - Administrators (from ADMIN_EMAILS) and invited members */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ admins: env.adminEmails, members: await invitations.findAllInvitations() });
  })
);

/** POST /members - Invite an email address */
router.post(
  '/',
  validateInvitation,
  asyncHandler(async (req, res) => {
    const { email } = req.body;
    const { id } = req.user as CurrentUser; // set, because requireAdmin has passed
    const invitation = env.adminEmails.includes(email)
      ? null
      : await invitations.createInvitation(email, id);
    if (!invitation) {
      throw new AppError('このメールアドレスは登録済みです', 409);
    }
    res.status(201).json(invitation);
  })
);

/** DELETE /members/:id - Cancel an invitation, and log the member out */
router.delete(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    const invitation = await invitations.deleteInvitation(req.params.id);
    if (!invitation) {
      throw new AppError('メンバーが見つかりません', 404);
    }
    res.json({ message: 'メンバーを削除しました', id: invitation.id });
  })
);

export default router;
