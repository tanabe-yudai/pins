// Custom error class for API errors
class AppError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.isOperational = true;
        Error.captureStackTrace(this, this.constructor);
    }
}

// 404 Not Found handler
function notFoundHandler(req, res, next) {
    const error = new AppError(`Not Found: ${req.originalUrl}`, 404);
    next(error);
}

// Global error handler middleware
function errorHandler(err, req, res, next) {
    const statusCode = err.statusCode || 500;
    const message = err.message || 'Internal Server Error';

    // Log error for debugging (only in development)
    if (process.env.NODE_ENV !== 'production') {
        console.error('Error:', {
            message: err.message,
            stack: err.stack,
            statusCode
        });
    } else if (!err.isOperational) {
        // Log unexpected errors in production
        console.error('Unexpected Error:', err);
    }

    res.status(statusCode).json({
        error: message,
        ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
    });
}

module.exports = {
    AppError,
    notFoundHandler,
    errorHandler
};
