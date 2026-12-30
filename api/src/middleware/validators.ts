import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { VALID_STATUSES, isValidStatus } from '../types';

// Security: Maximum allowed string lengths
const MAX_ADDRESS_LENGTH = 500;
const MAX_NOTE_LENGTH = 1000;
const MAX_EMAIL_LENGTH = 254;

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

function assertInRange(value: unknown, limit: number, label: string): void {
  const num = parseFloat(String(value));
  if (isNaN(num) || Math.abs(num) > limit) {
    throw new AppError(`${label}は-${limit}から${limit}の範囲で指定してください`, 400);
  }
}

function assertNonNegativeInteger(value: unknown, label: string): void {
  if (value === undefined || value === null) return;
  const num = parseInt(String(value), 10);
  if (isNaN(num) || num < 0) {
    throw new AppError(`${label}は0以上の整数で指定してください`, 400);
  }
}

/**
 * Validate and normalize the body of an order creation request
 */
export function validateOrder(req: Request, _res: Response, next: NextFunction): void {
  const { address, lat, lng, amount, eta, duration, note } = req.body;

  // Either address OR lat/lng is required
  const hasAddress = address && address.trim() !== '';
  const hasCoordinates = lat !== undefined && lat !== null && lng !== undefined && lng !== null;
  if (!hasAddress && !hasCoordinates) {
    throw new AppError('住所または緯度経度が必要です', 400);
  }

  if (hasAddress) {
    assertMaxLength(address, MAX_ADDRESS_LENGTH, '住所');
  }
  if (note) {
    assertMaxLength(note, MAX_NOTE_LENGTH, '備考');
    req.body.note = sanitizeString(note);
  }
  req.body.address = hasAddress ? sanitizeString(address) : '';

  if (hasCoordinates) {
    assertInRange(lat, 90, '緯度');
    assertInRange(lng, 180, '経度');
  } else {
    // (0, 0) marks an order without coordinates
    req.body.lat = 0;
    req.body.lng = 0;
  }

  assertNonNegativeInteger(amount, '金額');
  assertNonNegativeInteger(duration, '所要時間');

  if (eta && isNaN(new Date(eta).getTime())) {
    throw new AppError('配達予定時刻の形式が不正です', 400);
  }

  next();
}

/**
 * Validate the body of a status update request
 */
export function validateStatus(req: Request, _res: Response, next: NextFunction): void {
  const { status } = req.body;

  if (!status) {
    throw new AppError('ステータスは必須です', 400);
  }
  if (!isValidStatus(status)) {
    throw new AppError(
      `ステータスは ${VALID_STATUSES.join(', ')} のいずれかを指定してください`,
      400
    );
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
  const { email } = req.body;

  if (typeof email !== 'string' || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email.trim())) {
    throw new AppError('メールアドレスの形式が不正です', 400);
  }
  assertMaxLength(email.trim(), MAX_EMAIL_LENGTH, 'メールアドレス');
  req.body.email = sanitizeString(email).toLowerCase();

  next();
}
