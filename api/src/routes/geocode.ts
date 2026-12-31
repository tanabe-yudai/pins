import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validateGeocode } from '../middleware/validators';
import { geocodeAddress } from '../services/geocoding';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

/**
 * Stricter rate limiting for geocoding (external API)
 * Nominatim policy: at most 1 request per second
 * See: https://operations.osmfoundation.org/policies/nominatim/
 */
const geocodeLimiter = rateLimit({
  windowMs: 1000, // 1 second
  max: 1, // Limit to 1 geocoding request per second (per IP)
  message: { error: 'ジオコーディングリクエストが多すぎます。しばらくしてからお試しください。' },
  standardHeaders: true,
  legacyHeaders: false,
});

/** POST /geocode - Convert an address to coordinates */
router.post(
  '/',
  geocodeLimiter,
  validateGeocode,
  asyncHandler(async (req, res) => {
    res.json(await geocodeAddress(req.body.address));
  })
);

export default router;
