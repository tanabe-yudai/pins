const { AppError } = require('./errorHandler');

// Valid status values
const VALID_STATUSES = ['pending', 'delivering', 'delivered', 'completed'];

// Validate order creation/update data
function validateOrder(req, res, next) {
    const { address, lat, lng, amount, eta, duration } = req.body;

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
    const latNum = parseFloat(lat);
    const lngNum = parseFloat(lng);

    if (isNaN(latNum) || latNum < -90 || latNum > 90) {
        return next(new AppError('緯度は-90から90の範囲で指定してください', 400));
    }

    if (isNaN(lngNum) || lngNum < -180 || lngNum > 180) {
        return next(new AppError('経度は-180から180の範囲で指定してください', 400));
    }

    // Optional fields validation
    if (amount !== undefined && amount !== null) {
        const amountNum = parseInt(amount);
        if (isNaN(amountNum) || amountNum < 0) {
            return next(new AppError('金額は0以上の整数で指定してください', 400));
        }
    }

    if (duration !== undefined && duration !== null) {
        const durationNum = parseInt(duration);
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

// Validate status update
function validateStatus(req, res, next) {
    const { status } = req.body;

    if (!status) {
        return next(new AppError('ステータスは必須です', 400));
    }

    if (!VALID_STATUSES.includes(status)) {
        return next(new AppError(`ステータスは ${VALID_STATUSES.join(', ')} のいずれかを指定してください`, 400));
    }

    next();
}

// Validate ID parameter
function validateId(req, res, next) {
    const { id } = req.params;

    if (!id || isNaN(parseInt(id))) {
        return next(new AppError('有効なIDを指定してください', 400));
    }

    next();
}

// Validate geocode request
function validateGeocode(req, res, next) {
    const { address } = req.body;

    if (!address || address.trim() === '') {
        return next(new AppError('住所は必須です', 400));
    }

    next();
}

module.exports = {
    validateOrder,
    validateStatus,
    validateId,
    validateGeocode,
    VALID_STATUSES
};
