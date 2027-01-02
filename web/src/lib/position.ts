/**
 * Positions that may be unknown
 */
import type { Coordinate } from '../types';

/** Position of a pin, or null for one from before encryption without coordinates (then 0, 0) */
export function pinPosition({ lat, lng }: Coordinate): Coordinate | null {
  return lat === 0 && lng === 0 ? null : { lat, lng };
}
