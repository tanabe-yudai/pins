/**
 * Geocoding with OpenStreetMap Nominatim
 */
import axios from 'axios';
import { AppError } from '../middleware/errorHandler';
import { GeocodeResult } from '../types';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

function toAppError(error: unknown): AppError {
  const response = axios.isAxiosError(error) ? error.response : undefined;
  console.error('Geocoding error:', {
    message: error instanceof Error ? error.message : error,
    status: response?.status,
    data: response?.data,
  });

  switch (response?.status) {
    case 503:
      return new AppError(
        'ジオコーディングサービスが一時的に利用できません。しばらく待ってから再試行してください',
        503
      );
    case 429:
      return new AppError('リクエストが多すぎます。1秒以上待ってから再試行してください', 429);
    default:
      return new AppError('ジオコーディングに失敗しました', 500);
  }
}

async function search(address: string): Promise<NominatimResult[]> {
  try {
    const response = await axios.get<NominatimResult[]>(NOMINATIM_URL, {
      params: { q: address, format: 'json', limit: 1 },
      headers: { 'User-Agent': 'PinDeli/1.0 (Delivery Tracking Application)' },
    });
    return response.data ?? [];
  } catch (error) {
    throw toAppError(error);
  }
}

/** Convert an address to coordinates */
export async function geocodeAddress(address: string): Promise<GeocodeResult> {
  const [result] = await search(address);
  if (!result) {
    throw new AppError('住所が見つかりません', 404);
  }
  return {
    lat: parseFloat(result.lat),
    lng: parseFloat(result.lon),
    displayName: result.display_name,
  };
}
