/**
 * Members of a tenant. For its administrators only.
 */
import { Router } from 'express';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { requireTenant } from '../middleware/tenant';
import { validateId, validateInvitation } from '../middleware/validators';
import * as invitations from '../repositories/invitations';
import { CurrentUser, Membership } from '../types';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/** Emails that are administrators without an invitation */
const builtInAdmins = (tenant: Membership): string[] => (tenant.is_default ? env.adminEmails : []);

/** GET /members - Built-in administrators and invited members */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const tenant = requireTenant(req);
    res.json({
      admins: builtInAdmins(tenant),
      members: await invitations.findInvitations(tenant.id),
    });
  })
);

/** POST /members - Invite an email address */
router.post(
  '/',
  validateInvitation,
  asyncHandler(async (req, res) => {
    const tenant = requireTenant(req);
    const { email, role } = req.body;
    const { id } = req.user as CurrentUser; // set, because requireAdmin has passed
    const invitation = builtInAdmins(tenant).includes(email)
      ? null
      : await invitations.createInvitation(tenant.id, email, role, id);
    if (!invitation) {
      throw new AppError('このメールアドレスは登録済みです', 409);
    }
    res.status(201).json(invitation);
  })
);

/**
 * DELETE /members/:id - Cancel an invitation, which ends the membership.
 * Not one's own, so that a tenant always keeps an administrator.
 */
router.delete(
  '/:id',
  validateId,
  asyncHandler(async (req, res) => {
    const { id } = req.user as CurrentUser; // set, because requireAdmin has passed
    const invitation = await invitations.deleteInvitation(requireTenant(req).id, req.params.id, id);
    if (!invitation) {
      throw new AppError('メンバーが見つからないか、自分自身のため削除できません', 404);
    }
    res.json({ message: 'メンバーを削除しました', id: invitation.id });
  })
);

export default router;
