import { Router, Request, Response, NextFunction } from 'express';
import axios from 'axios';
import rateLimit from 'express-rate-limit';
import { AppError } from '../middleware/errorHandler';
import { validateGeocode } from '../middleware/validators';
import { GeocodeRequest, GeocodeResult } from '../types';

const router = Router();

// Nominatim API response type
interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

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

/**
 * POST /geocode
 * Convert address to coordinates using OpenStreetMap Nominatim
 */
router.post(
  '/',
  geocodeLimiter,
  validateGeocode,
  async (
    req: Request<object, object, GeocodeRequest>,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const { address } = req.body;

      const response = await axios.get<NominatimResult[]>(
        'https://nominatim.openstreetmap.org/search',
        {
          params: {
            q: address,
            format: 'json',
            limit: 1
          },
          headers: {
            'User-Agent': 'PinDeli/1.0 (Delivery Tracking Application)'
          }
        }
      );

      if (response.data && response.data.length > 0) {
        const result = response.data[0];
        const geocodeResult: GeocodeResult = {
          lat: parseFloat(result.lat),
          lng: parseFloat(result.lon),
          displayName: result.display_name
        };
        res.json(geocodeResult);
      } else {
        throw new AppError('住所が見つかりません', 404);
      }
    } catch (error) {
      if (error instanceof AppError) {
        next(error);
      } else if (error instanceof Error) {
        console.error('Geocoding error:', error.message);

        // Check if it's an Axios error
        if ('response' in error) {
          const axiosError = error as any;
          console.error('Nominatim API error:', {
            status: axiosError.response?.status,
            statusText: axiosError.response?.statusText,
            data: axiosError.response?.data
          });

          if (axiosError.response?.status === 503) {
            next(new AppError('ジオコーディングサービスが一時的に利用できません。しばらく待ってから再試行してください', 503));
          } else if (axiosError.response?.status === 429) {
            next(new AppError('リクエストが多すぎます。1秒以上待ってから再試行してください', 429));
          } else {
            next(new AppError('ジオコーディングに失敗しました', 500));
          }
        } else {
          next(new AppError('ジオコーディングに失敗しました', 500));
        }
      } else {
        next(new AppError('ジオコーディングに失敗しました', 500));
      }
    }
  }
);

export default router;
