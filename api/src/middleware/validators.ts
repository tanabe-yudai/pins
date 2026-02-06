import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { VALID_STATUSES, isValidStatus } from '../types';

// Security: Maximum allowed string lengths
const MAX_ADDRESS_LENGTH = 500;
const MAX_NOTE_LENGTH = 1000;

/**
 * Sanitize string input - remove potentially dangerous characters
 * Note: This is a secondary defense; primary protection comes from parameterized queries
 */
function sanitizeString(input: string): string {
  // Trim whitespace
  let sanitized = input.trim();
  // Remove null bytes (can cause issues in some systems)
  sanitized = sanitized.replace(/\0/g, '');
  return sanitized;
}

/**
 * Validate order creation/update data
 * Checks required fields and validates data types/ranges
 */
export function validateOrder(req: Request, _res: Response, next: NextFunction): void {
  const { address, lat, lng, amount, eta, duration, note } = req.body as {
    address?: string;
    lat?: number | string;
    lng?: number | string;
    amount?: number | string;
    eta?: string;
    duration?: number | string;
    note?: string;
  };

  // Either address OR lat/lng is required
  const hasAddress = address && address.trim() !== '';
  const hasCoordinates = lat !== undefined && lat !== null && lng !== undefined && lng !== null;

  if (!hasAddress && !hasCoordinates) {
    return next(new AppError('住所または緯度経度が必要です', 400));
  }

  // Validate and sanitize address if provided
  if (hasAddress) {
    if (address.length > MAX_ADDRESS_LENGTH) {
      return next(new AppError(`住所は${MAX_ADDRESS_LENGTH}文字以内で入力してください`, 400));
    }
    req.body.address = sanitizeString(address);
  } else {
    req.body.address = '';
  }

  // If coordinates are not provided, set default values (0, 0)
  if (!hasCoordinates) {
    req.body.lat = 0;
    req.body.lng = 0;
  }

  // Note validation
  if (note && note.length > MAX_NOTE_LENGTH) {
    return next(new AppError(`備考は${MAX_NOTE_LENGTH}文字以内で入力してください`, 400));
  }

  if (note) {
    req.body.note = sanitizeString(note);
  }

  // Type validation for coordinates (only if provided)
  if (hasCoordinates) {
    const latNum = parseFloat(String(lat));
    const lngNum = parseFloat(String(lng));

    if (isNaN(latNum) || latNum < -90 || latNum > 90) {
      return next(new AppError('緯度は-90から90の範囲で指定してください', 400));
    }

    if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
      return next(new AppError('経度は-180から180の範囲で指定してください', 400));
    }
  }

  // Optional fields validation
  if (amount !== undefined && amount !== null) {
    const amountNum = parseInt(String(amount), 10);
    if (isNaN(amountNum) || amountNum < 0) {
      return next(new AppError('金額は0以上の整数で指定してください', 400));
    }
  }

  if (duration !== undefined && duration !== null) {
    const durationNum = parseInt(String(duration), 10);
    if (isNaN(durationNum) || durationNum < 0) {
      return next(new AppError('所要時間は0以上の整数で指定してください', 400));
    }
  }

  if (eta !== undefined && eta !== null && eta !== '') {
    const etaDate = new Date(eta);
    if (isNaN(etaDate.getTime())) {
      return next(new AppError('配達予定時刻の形式が不正です', 400));
    }
  }

  next();
}

/**
 * Validate status update request
 * Ensures status is one of the valid values
 */
export function validateStatus(req: Request, _res: Response, next: NextFunction): void {
  const { status } = req.body as { status?: string };

  if (!status) {
    return next(new AppError('ステータスは必須です', 400));
  }

  if (!isValidStatus(status)) {
    return next(
      new AppError(`ステータスは ${VALID_STATUSES.join(', ')} のいずれかを指定してください`, 400)
    );
  }

  next();
}

/**
 * Validate ID parameter
 * Ensures ID is a valid integer
 */
export function validateId(req: Request, _res: Response, next: NextFunction): void {
  const { id } = req.params;

  if (!id || isNaN(parseInt(id, 10))) {
    return next(new AppError('有効なIDを指定してください', 400));
  }

  next();
}

/**
 * Validate geocode request
 * Ensures address is provided and within limits
 */
export function validateGeocode(req: Request, _res: Response, next: NextFunction): void {
  const { address } = req.body as { address?: string };

  if (!address || address.trim() === '') {
    return next(new AppError('住所は必須です', 400));
  }

  if (address.length > MAX_ADDRESS_LENGTH) {
    return next(new AppError(`住所は${MAX_ADDRESS_LENGTH}文字以内で入力してください`, 400));
  }

  // Sanitize and normalize address
  req.body.address = sanitizeString(address);

  next();
}

// ========================================
// Encrypted Order Validators
// ========================================

const BASE64_PATTERN = /^[A-Za-z0-9+/]+=*$/;
const MAX_ENCRYPTED_FIELD_LENGTH = 10000;

/**
 * Check if a string looks like valid Base64
 */
function isValidBase64(value: string): boolean {
  return value.length <= MAX_ENCRYPTED_FIELD_LENGTH && BASE64_PATTERN.test(value);
}

/**
 * Validate encrypted order creation request
 * PII fields are encrypted (Base64 strings), non-PII fields validated normally
 */
export function validateEncryptedOrder(req: Request, _res: Response, next: NextFunction): void {
  const {
    address_encrypted, lat_encrypted, lng_encrypted,
    encryption_iv, note, duration, eta,
  } = req.body;

  // Required encrypted fields
  if (!address_encrypted || typeof address_encrypted !== 'string') {
    return next(new AppError('暗号化された住所は必須です', 400));
  }

  if (!lat_encrypted || typeof lat_encrypted !== 'string') {
    return next(new AppError('暗号化された緯度は必須です', 400));
  }

  if (!lng_encrypted || typeof lng_encrypted !== 'string') {
    return next(new AppError('暗号化された経度は必須です', 400));
  }

  if (!encryption_iv || typeof encryption_iv !== 'string') {
    return next(new AppError('暗号化IVは必須です', 400));
  }

  // Validate Base64 format for encrypted fields
  const encryptedFields = { address_encrypted, lat_encrypted, lng_encrypted };
  for (const [key, value] of Object.entries(encryptedFields)) {
    if (!isValidBase64(value as string)) {
      return next(new AppError(`${key} の形式が不正です`, 400));
    }
  }

  // Optional encrypted fields
  const { customer_name_encrypted, amount_encrypted } = req.body;
  if (customer_name_encrypted && !isValidBase64(customer_name_encrypted)) {
    return next(new AppError('customer_name_encrypted の形式が不正です', 400));
  }
  if (amount_encrypted && !isValidBase64(amount_encrypted)) {
    return next(new AppError('amount_encrypted の形式が不正です', 400));
  }

  // Non-encrypted fields: validate as before
  if (note && note.length > MAX_NOTE_LENGTH) {
    return next(new AppError(`備考は${MAX_NOTE_LENGTH}文字以内で入力してください`, 400));
  }
  if (note) {
    req.body.note = sanitizeString(note);
  }

  if (duration !== undefined && duration !== null) {
    const durationNum = parseInt(String(duration), 10);
    if (isNaN(durationNum) || durationNum < 0) {
      return next(new AppError('所要時間は0以上の整数で指定してください', 400));
    }
  }

  if (eta !== undefined && eta !== null && eta !== '') {
    const etaDate = new Date(eta);
    if (isNaN(etaDate.getTime())) {
      return next(new AppError('配達予定時刻の形式が不正です', 400));
    }
  }

  next();
}

/**
 * Validate encrypted status update request
 */
export function validateEncryptedStatus(req: Request, _res: Response, next: NextFunction): void {
  const { status, received_amount_encrypted } = req.body;

  if (!status) {
    return next(new AppError('ステータスは必須です', 400));
  }

  if (!isValidStatus(status)) {
    return next(
      new AppError(`ステータスは ${VALID_STATUSES.join(', ')} のいずれかを指定してください`, 400)
    );
  }

  if (received_amount_encrypted && !isValidBase64(received_amount_encrypted)) {
    return next(new AppError('received_amount_encrypted の形式が不正です', 400));
  }

  next();
}

export { VALID_STATUSES };
