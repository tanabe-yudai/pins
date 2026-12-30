/**
 * Members: who is invited to the store. For administrators only.
 */
import { Router } from 'express';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { validateId, validateInvitation } from '../middleware/validators';
import * as invitations from '../repositories/invitations';
import { User } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/** GET /members - Administrators from ADMIN_EMAILS, and invited members */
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
    const { email, role } = req.body;
    const { id } = req.user as User; // set, because requireAdmin has passed
    const invitation = env.adminEmails.includes(email)
      ? null
      : await invitations.createInvitation(email, role, id);
    if (!invitation) {
      throw new AppError('このメールアドレスは登録済みです', 409);
    }
    res.status(201).json(invitation);
  })
);

/**
 * DELETE /members/:id - Cancel an invitation, which ends the membership.
 * Not one's own, so that a store always keeps an administrator.
 */
router.delete(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    const { id } = req.user as User; // set, because requireAdmin has passed
    const invitation = await invitations.deleteInvitation(req.params.id, id);
    if (!invitation) {
      throw new AppError('メンバーが見つからないか、自分自身のため削除できません', 404);
    }
    res.json({ message: 'メンバーを削除しました', id: invitation.id });
  })
);

export default router;
