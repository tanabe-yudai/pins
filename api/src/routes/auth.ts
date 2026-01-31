/**
 * Authentication Routes
 * JWT-based OIDC authentication
 */
import { Router, Request, Response, NextFunction, CookieOptions } from 'express';
import crypto from 'crypto';
import { AppError } from '../middleware/errorHandler';
import {
  setTokenCookies,
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  CSRF_TOKEN_COOKIE,
} from '../middleware/auth';
import {
  initializeOIDC,
  isOIDCEnabled,
  getAuthorizationUrl,
  handleCallback,
  generateOIDCState,
} from '../services/oidc';

const router = Router();

// Temporary storage for OIDC state (in production, use Redis or DB)
const oidcStates = new Map<string, { nonce: string; expiresAt: number }>();

// Initialize OIDC on startup
initializeOIDC().catch(console.error);

/**
 * POST /auth/logout - Logout and clear cookies
 */
router.post(
  '/logout',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookieOptions: CookieOptions = {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
      };

      res.clearCookie(ACCESS_TOKEN_COOKIE, cookieOptions);
      res.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions);
      res.clearCookie(CSRF_TOKEN_COOKIE, { ...cookieOptions, httpOnly: false });

      res.json({ message: 'ログアウトしました' });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/me - Get current user info from JWT claims
 */
router.get(
  '/me',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new AppError('認証が必要です', 401);
      }

      res.json({
        user: {
          sub: req.user.sub,
          email: req.user.email,
          name: req.user.name || null,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/oidc - Start OIDC authentication flow
 */
router.get(
  '/oidc',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!isOIDCEnabled()) {
        throw new AppError('OIDC認証は現在無効です', 400);
      }

      const callbackUrl = process.env.OIDC_CALLBACK_URL;
      if (!callbackUrl) {
        throw new AppError('OIDC設定が不完全です', 500);
      }

      const state = generateOIDCState();
      const nonce = generateOIDCState();

      oidcStates.set(state, {
        nonce,
        expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes
      });

      const authUrl = getAuthorizationUrl(callbackUrl, state, nonce);
      res.redirect(authUrl);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/oidc/callback - Handle OIDC callback
 * Stores JWT tokens directly in cookies (no DB)
 */
router.get(
  '/oidc/callback',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const state = req.query.state as string;
      const storedData = oidcStates.get(state);

      if (!storedData || storedData.expiresAt < Date.now()) {
        oidcStates.delete(state);
        throw new AppError('認証セッションが無効または期限切れです', 400);
      }

      oidcStates.delete(state);

      const callbackUrl = process.env.OIDC_CALLBACK_URL;
      if (!callbackUrl) {
        throw new AppError('OIDC設定が不完全です', 500);
      }

      const fullCallbackUrl = new URL(
        req.originalUrl,
        `${req.protocol}://${req.get('host')}`
      );

      const result = await handleCallback(
        callbackUrl,
        fullCallbackUrl,
        state,
        storedData.nonce
      );

      // Store JWT tokens in HttpOnly cookies
      setTokenCookies(res, result.accessToken, result.refreshToken);

      // Set CSRF token cookie (readable by frontend)
      const csrfToken = crypto.randomBytes(32).toString('hex');
      res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        path: '/',
      });

      // Redirect to frontend
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
      res.redirect(frontendUrl);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /auth/oidc/status - Check if OIDC is enabled
 */
router.get('/oidc/status', (_req: Request, res: Response): void => {
  res.json({
    enabled: isOIDCEnabled(),
  });
});

export default router;
