const { AppError } = require('./errorHandler');

// API Key authentication middleware
function authMiddleware(req, res, next) {
    // Skip authentication for health check
    if (req.path === '/health') {
        return next();
    }

    // Skip authentication if API_KEY is not configured (development mode)
    const apiKey = process.env.API_KEY;
    if (!apiKey) {
        return next();
    }

    // Check for API key in header
    const providedKey = req.headers['x-api-key'];

    if (!providedKey) {
        return next(new AppError('APIキーが必要です', 401));
    }

    if (providedKey !== apiKey) {
        return next(new AppError('無効なAPIキーです', 403));
    }

    next();
}

module.exports = authMiddleware;
