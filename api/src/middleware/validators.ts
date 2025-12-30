import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { VALID_STATUSES, isValidStatus } from '../types';

/**
 * Validate order creation/update data
 * Checks required fields and validates data types/ranges
 */
export function validateOrder(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const { address, lat, lng, amount, eta, duration } = req.body as {
    address?: string;
    lat?: number | string;
    lng?: number | string;
    amount?: number | string;
    eta?: string;
    duration?: number | string;
  };

  // Required fields check
  if (!address || address.trim() === '') {
    return next(new AppError('住所は必須です', 400));
  }

  if (lat === undefined || lat === null) {
    return next(new AppError('緯度は必須です', 400));
  }

  if (lng === undefined || lng === null) {
    return next(new AppError('経度は必須です', 400));
  }

  // Type validation
  const latNum = parseFloat(String(lat));
  const lngNum = parseFloat(String(lng));

  if (isNaN(latNum) || latNum < -90 || latNum > 90) {
    return next(new AppError('緯度は-90から90の範囲で指定してください', 400));
  }

  if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
    return next(new AppError('経度は-180から180の範囲で指定してください', 400));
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
export function validateStatus(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const { status } = req.body as { status?: string };

  if (!status) {
    return next(new AppError('ステータスは必須です', 400));
  }

  if (!isValidStatus(status)) {
    return next(
      new AppError(
        `ステータスは ${VALID_STATUSES.join(', ')} のいずれかを指定してください`,
        400
      )
    );
  }

  next();
}

/**
 * Validate ID parameter
 * Ensures ID is a valid integer
 */
export function validateId(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const { id } = req.params;

  if (!id || isNaN(parseInt(id, 10))) {
    return next(new AppError('有効なIDを指定してください', 400));
  }

  next();
}

/**
 * Validate geocode request
 * Ensures address is provided
 */
export function validateGeocode(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const { address } = req.body as { address?: string };

  if (!address || address.trim() === '') {
    return next(new AppError('住所は必須です', 400));
  }

  next();
}

export { VALID_STATUSES };
