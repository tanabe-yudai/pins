/**
 * Key Management Routes
 * Envelope encryption key operations (wrapped TMK CRUD)
 */
import { Router, Request, Response, NextFunction } from 'express';
import pool from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { WrappedKeyRecord, WrappedKeyResponse, StoreWrappedKeyRequest } from '../types';

const router = Router();

/**
 * GET /keys/wrapped-tmk
 * Get the current user's wrapped TMK for the active tenant
 */
router.get('/wrapped-tmk', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || !req.tenant) {
      throw new AppError('認証とテナント情報が必要です', 401);
    }

    const result = await pool.query<WrappedKeyRecord>(
      `SELECT * FROM shared.wrapped_keys
       WHERE tenant_id = $1 AND user_sub = $2
       ORDER BY key_version DESC LIMIT 1`,
      [req.tenant.id, req.user.sub]
    );

    if (result.rows.length === 0) {
      // No key found - client should initiate TMK setup
      res.json(null);
      return;
    }

    const record = result.rows[0];
    const response: WrappedKeyResponse = {
      wrapped_tmk: record.wrapped_tmk.toString('base64'),
      tmk_iv: record.tmk_iv.toString('base64'),
      kek_salt: record.kek_salt.toString('base64'),
      kek_iterations: record.kek_iterations,
      key_version: record.key_version,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
});

/**
 * POST /keys/wrapped-tmk
 * Store initial wrapped TMK (first admin setup)
 */
router.post('/wrapped-tmk', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || !req.tenant) {
      throw new AppError('認証とテナント情報が必要です', 401);
    }

    // Check if TMK already exists for this tenant
    const existing = await pool.query(
      'SELECT id FROM shared.wrapped_keys WHERE tenant_id = $1 LIMIT 1',
      [req.tenant.id]
    );

    if (existing.rows.length > 0) {
      throw new AppError('このテナントのTMKは既にセットアップ済みです', 409);
    }

    const { wrapped_tmk, tmk_iv, kek_salt, kek_iterations } = req.body as StoreWrappedKeyRequest;

    if (!wrapped_tmk || !tmk_iv || !kek_salt) {
      throw new AppError('wrapped_tmk, tmk_iv, kek_salt は必須です', 400);
    }

    await pool.query(
      `INSERT INTO shared.wrapped_keys (tenant_id, user_sub, wrapped_tmk, tmk_iv, kek_salt, kek_iterations)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        req.tenant.id,
        req.user.sub,
        Buffer.from(wrapped_tmk, 'base64'),
        Buffer.from(tmk_iv, 'base64'),
        Buffer.from(kek_salt, 'base64'),
        kek_iterations || 600000,
      ]
    );

    res.status(201).json({ message: 'TMKをセットアップしました' });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /keys/wrapped-tmk
 * Re-wrap TMK after password change
 */
router.put('/wrapped-tmk', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || !req.tenant) {
      throw new AppError('認証とテナント情報が必要です', 401);
    }

    const { wrapped_tmk, tmk_iv, kek_salt, kek_iterations } = req.body as StoreWrappedKeyRequest;

    if (!wrapped_tmk || !tmk_iv || !kek_salt) {
      throw new AppError('wrapped_tmk, tmk_iv, kek_salt は必須です', 400);
    }

    const result = await pool.query(
      `UPDATE shared.wrapped_keys
       SET wrapped_tmk = $1, tmk_iv = $2, kek_salt = $3, kek_iterations = $4, updated_at = NOW()
       WHERE tenant_id = $5 AND user_sub = $6 AND key_version = (
         SELECT MAX(key_version) FROM shared.wrapped_keys
         WHERE tenant_id = $5 AND user_sub = $6
       )`,
      [
        Buffer.from(wrapped_tmk, 'base64'),
        Buffer.from(tmk_iv, 'base64'),
        Buffer.from(kek_salt, 'base64'),
        kek_iterations || 600000,
        req.tenant.id,
        req.user.sub,
      ]
    );

    if (result.rowCount === 0) {
      throw new AppError('更新対象の鍵が見つかりません', 404);
    }

    res.json({ message: 'TMKを再ラッピングしました' });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /keys/wrapped-tmk/member
 * Store wrapped TMK for a new member (admin wraps TMK with member's KEK)
 */
router.post('/wrapped-tmk/member', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || !req.tenant) {
      throw new AppError('認証とテナント情報が必要です', 401);
    }

    const { user_sub, wrapped_tmk, tmk_iv, kek_salt, kek_iterations } = req.body;

    if (!user_sub || !wrapped_tmk || !tmk_iv || !kek_salt) {
      throw new AppError('user_sub, wrapped_tmk, tmk_iv, kek_salt は必須です', 400);
    }

    // Check if the requesting user has a key (only users with TMK can invite)
    const adminKey = await pool.query(
      'SELECT id FROM shared.wrapped_keys WHERE tenant_id = $1 AND user_sub = $2 LIMIT 1',
      [req.tenant.id, req.user.sub]
    );

    if (adminKey.rows.length === 0) {
      throw new AppError('TMKをセットアップしていないユーザーはメンバーを招待できません', 403);
    }

    await pool.query(
      `INSERT INTO shared.wrapped_keys (tenant_id, user_sub, wrapped_tmk, tmk_iv, kek_salt, kek_iterations)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, user_sub, key_version) DO UPDATE
       SET wrapped_tmk = EXCLUDED.wrapped_tmk,
           tmk_iv = EXCLUDED.tmk_iv,
           kek_salt = EXCLUDED.kek_salt,
           kek_iterations = EXCLUDED.kek_iterations,
           updated_at = NOW()`,
      [
        req.tenant.id,
        user_sub,
        Buffer.from(wrapped_tmk, 'base64'),
        Buffer.from(tmk_iv, 'base64'),
        Buffer.from(kek_salt, 'base64'),
        kek_iterations || 600000,
      ]
    );

    res.status(201).json({ message: 'メンバーの鍵を保存しました' });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /keys/wrapped-tmk/recovery
 * Store recovery-phrase-wrapped TMK (during initial TMK setup)
 */
router.post('/wrapped-tmk/recovery', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || !req.tenant) {
      throw new AppError('認証とテナント情報が必要です', 401);
    }

    const { wrapped_tmk, tmk_iv, kek_salt, kek_iterations } = req.body as StoreWrappedKeyRequest;

    if (!wrapped_tmk || !tmk_iv || !kek_salt) {
      throw new AppError('wrapped_tmk, tmk_iv, kek_salt は必須です', 400);
    }

    await pool.query(
      `INSERT INTO shared.wrapped_keys (tenant_id, user_sub, wrapped_tmk, tmk_iv, kek_salt, kek_iterations)
       VALUES ($1, '__recovery__', $2, $3, $4, $5)
       ON CONFLICT (tenant_id, user_sub, key_version) DO UPDATE
       SET wrapped_tmk = EXCLUDED.wrapped_tmk,
           tmk_iv = EXCLUDED.tmk_iv,
           kek_salt = EXCLUDED.kek_salt,
           kek_iterations = EXCLUDED.kek_iterations,
           updated_at = NOW()`,
      [
        req.tenant.id,
        Buffer.from(wrapped_tmk, 'base64'),
        Buffer.from(tmk_iv, 'base64'),
        Buffer.from(kek_salt, 'base64'),
        kek_iterations || 600000,
      ]
    );

    res.status(201).json({ message: 'リカバリーキーを保存しました' });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /keys/recover
 * Recover TMK using recovery phrase, then re-wrap with new password
 */
router.post('/recover', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.tenant) {
      throw new AppError('テナント情報が必要です', 401);
    }

    // This endpoint returns the recovery-wrapped TMK
    // The client will unwrap it with the recovery phrase and re-wrap with new password
    const result = await pool.query<WrappedKeyRecord>(
      `SELECT * FROM shared.wrapped_keys
       WHERE tenant_id = $1 AND user_sub = '__recovery__'
       ORDER BY key_version DESC LIMIT 1`,
      [req.tenant.id]
    );

    if (result.rows.length === 0) {
      throw new AppError('リカバリーキーが設定されていません', 404);
    }

    const record = result.rows[0];
    const response: WrappedKeyResponse = {
      wrapped_tmk: record.wrapped_tmk.toString('base64'),
      tmk_iv: record.tmk_iv.toString('base64'),
      kek_salt: record.kek_salt.toString('base64'),
      kek_iterations: record.kek_iterations,
      key_version: record.key_version,
    };

    res.json(response);
  } catch (error) {
    next(error);
  }
});

export default router;
