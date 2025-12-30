const express = require('express');
const router = express.Router();
const axios = require('axios');
const rateLimit = require('express-rate-limit');
const { AppError } = require('../middleware/errorHandler');
const { validateGeocode } = require('../middleware/validators');

// Stricter rate limiting for geocoding (external API)
// Nominatim policy: at most 1 request per second
const geocodeLimiter = rateLimit({
    windowMs: 1000, // 1 second
    max: 1, // Limit to 1 geocoding request per second (per IP)
    message: { error: 'ジオコーディングリクエストが多すぎます。しばらくしてからお試しください。' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Geocoding endpoint (using OpenStreetMap Nominatim)
// Note: Nominatim Usage Policy requires at most 1 request per second
// See: https://operations.osmfoundation.org/policies/nominatim/
router.post('/', geocodeLimiter, validateGeocode, async (req, res, next) => {
    try {
        const { address } = req.body;

        const response = await axios.get('https://nominatim.openstreetmap.org/search', {
            params: {
                q: address,
                format: 'json',
                limit: 1
            },
            headers: {
                'User-Agent': 'PinDeli/1.0 (Delivery Tracking Application)'
            }
        });

        if (response.data && response.data.length > 0) {
            const result = response.data[0];
            res.json({
                lat: parseFloat(result.lat),
                lng: parseFloat(result.lon),
                displayName: result.display_name
            });
        } else {
            throw new AppError('住所が見つかりません', 404);
        }
    } catch (error) {
        if (error instanceof AppError) {
            next(error);
        } else {
            console.error('Geocoding error:', error.message);
            next(new AppError('ジオコーディングに失敗しました', 500));
        }
    }
});

module.exports = router;
