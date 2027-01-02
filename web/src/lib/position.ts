/**
 * Positions that may be unknown: of the user, or of old pins
 */
import type { Coordinate, FallbackView } from '../types';

/** Position of a pin, or null for one from before encryption without coordinates (then 0, 0) */
export function pinPosition({ lat, lng }: Coordinate): Coordinate | null {
  return lat === 0 && lng === 0 ? null : { lat, lng };
}

/** Why the current position could not be found, for the user */
export function geolocationErrorMessage(error: unknown): string {
  // Older browsers do not have GeolocationPositionError (it was PositionError)
  if (
    typeof GeolocationPositionError !== 'undefined' &&
    error instanceof GeolocationPositionError
  ) {
    switch (error.code) {
      case error.PERMISSION_DENIED:
        return '位置情報の使用が許可されていません';
      case error.POSITION_UNAVAILABLE:
        return '位置情報が利用できません';
      case error.TIMEOUT:
        return '位置情報の取得がタイムアウトしました';
    }
  }
  return '位置情報の取得に失敗しました';
}

/**
 * Without the current position, the map would stay at the default center, where a click
 * puts a pin far away. Show the pins instead, and tell the user.
 * @param item - What a pin is called, such as 案件
 */
export function fallbackView(error: unknown, pins: Coordinate[], item: string): FallbackView {
  const positions = pins.map(pinPosition).filter(position => position !== null);
  const where = positions.length
    ? `登録済みの${item}の周りを表示しています`
    : '地図は現在地ではありません';
  return {
    positions,
    notice: `${geolocationErrorMessage(error)}。${where}。場所を確かめてから地図をクリックしてください`,
  };
}
