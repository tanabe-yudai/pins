import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { VALID_STATUSES, isValidStatus } from '../types';

// Security: Maximum allowed string length
const MAX_ADDRESS_LENGTH = 500;
const MAX_EMAIL_LENGTH = 254;
const MAX_TENANT_NAME_LENGTH = 100;

/**
 * Trim whitespace and remove null bytes
 * Note: This is a secondary defense; primary protection comes from parameterized queries
 */
function sanitizeString(input: string): string {
  return input.trim().replace(/\0/g, '');
}

function assertMaxLength(value: string, max: number, label: string): void {
  if (value.length > max) {
    throw new AppError(`${label}は${max}文字以内で入力してください`, 400);
  }
}

/** Format written by web/src/lib/crypto.ts: version, then Base64 of IV and ciphertext */
const ENCRYPTED_DATA_PATTERN = /^v1\.[A-Za-z0-9+/]{40,}={0,2}$/;
const KEY_ID_PATTERN = /^[A-Za-z0-9+/]{22}==$/;

function assertEncrypted(value: unknown): void {
  if (typeof value !== 'string' || !ENCRYPTED_DATA_PATTERN.test(value)) {
    throw new AppError('暗号化されたデータが必要です', 400);
  }
}

/**
 * Validate the encrypted contents of an order.
 * The server cannot read them, so the web form checks the values before encryption.
 */
export function validateEncryptedOrder(req: Request, _res: Response, next: NextFunction): void {
  assertEncrypted(req.body.encrypted_data);
  next();
}

/**
 * Validate the body of a request that encrypts an old order and its history
 */
export function validateEncryption(req: Request, _res: Response, next: NextFunction): void {
  const { encrypted_data, history } = req.body;
  assertEncrypted(encrypted_data);
  if (!Array.isArray(history)) {
    throw new AppError('ステータス履歴が必要です', 400);
  }
  for (const entry of history) {
    if (!Number.isInteger(entry?.id)) {
      throw new AppError('有効なIDを指定してください', 400);
    }
    assertEncrypted(entry.encrypted_data);
  }
  next();
}

/**
 * Validate the ID of the store key
 */
export function validateKeyId(req: Request, _res: Response, next: NextFunction): void {
  const { key_id } = req.body;
  if (typeof key_id !== 'string' || !KEY_ID_PATTERN.test(key_id)) {
    throw new AppError('店舗キーのIDが不正です', 400);
  }
  next();
}

/**
 * Validate the body of a status update request
 */
export function validateStatus(req: Request, _res: Response, next: NextFunction): void {
  const { status, encrypted_data } = req.body;

  if (!status) {
    throw new AppError('ステータスは必須です', 400);
  }
  if (!isValidStatus(status)) {
    throw new AppError(
      `ステータスは ${VALID_STATUSES.join(', ')} のいずれかを指定してください`,
      400
    );
  }
  if (encrypted_data !== undefined && encrypted_data !== null) {
    assertEncrypted(encrypted_data);
  }

  next();
}

/**
 * Validate the ID parameter
 */
export function validateId(req: Request, _res: Response, next: NextFunction): void {
  if (isNaN(parseInt(req.params.id, 10))) {
    throw new AppError('有効なIDを指定してください', 400);
  }

  next();
}

/**
 * Validate and normalize the body of a geocoding request
 */
export function validateGeocode(req: Request, _res: Response, next: NextFunction): void {
  const { address } = req.body;

  if (!address || address.trim() === '') {
    throw new AppError('住所は必須です', 400);
  }
  assertMaxLength(address, MAX_ADDRESS_LENGTH, '住所');
  req.body.address = sanitizeString(address);

  next();
}

/**
 * Validate and normalize the body of an invitation
 */
export function validateInvitation(req: Request, _res: Response, next: NextFunction): void {
  const { email, role = 'member' } = req.body;

  if (typeof email !== 'string' || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email.trim())) {
    throw new AppError('メールアドレスの形式が不正です', 400);
  }
  assertMaxLength(email.trim(), MAX_EMAIL_LENGTH, 'メールアドレス');
  if (role !== 'admin' && role !== 'member') {
    throw new AppError('役割の指定が不正です', 400);
  }
  req.body.email = sanitizeString(email).toLowerCase();
  req.body.role = role;

  next();
}

/**
 * Validate and normalize the name of a tenant
 */
export function validateTenantName(req: Request, _res: Response, next: NextFunction): void {
  const { name } = req.body;

  if (typeof name !== 'string' || sanitizeString(name) === '') {
    throw new AppError('店舗名は必須です', 400);
  }
  req.body.name = sanitizeString(name);
  assertMaxLength(req.body.name, MAX_TENANT_NAME_LENGTH, '店舗名');

  next();
}

/**
 * Validate the body of a tenant status update
 */
export function validateTenantStatus(req: Request, _res: Response, next: NextFunction): void {
  if (req.body.status !== 'active' && req.body.status !== 'suspended') {
    throw new AppError('ステータスの指定が不正です', 400);
  }

  next();
}
