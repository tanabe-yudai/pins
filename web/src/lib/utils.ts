/**
 * Utility functions
 */

/**
 * Check if running on mobile device
 */
export function isMobileDevice(): boolean {
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

/**
 * Get Google Maps URL for navigation
 * @param lat - Latitude
 * @param lng - Longitude
 */
export function getGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

/**
 * Get Google Maps URL for navigation using address
 * @param address - Address string
 */
export function getGoogleMapsUrlByAddress(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

/**
 * Open Google Maps navigation in new tab (supports both coordinates and address)
 * @param latOrAddress - Latitude or address string
 * @param lng - Longitude (optional, if first param is address)
 */
export function openNavigation(latOrAddress: number | string, lng?: number): void {
  let mapsUrl: string;

  if (typeof latOrAddress === 'string') {
    // Address-based navigation
    mapsUrl = getGoogleMapsUrlByAddress(latOrAddress);
  } else if (lng !== undefined) {
    // Coordinate-based navigation
    mapsUrl = getGoogleMapsUrl(latOrAddress, lng);
  } else {
    console.error('Invalid navigation parameters');
    return;
  }

  window.open(mapsUrl, '_blank');
}

/**
 * Format date string to Japanese locale
 * @param dateString - ISO date string
 */
export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return '-';
  return new Date(dateString).toLocaleString('ja-JP');
}

/**
 * Format currency to Japanese Yen
 * @param amount - Amount in Yen
 */
export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '-';
  return `¥${Number(amount).toLocaleString()}`;
}

/**
 * Format duration in minutes
 * @param minutes - Duration in minutes
 */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '-';
  return `${minutes}分`;
}

/**
 * Get element by ID with type assertion
 * @param id - Element ID
 * @throws Error if element not found
 */
export function getElementById<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Element with id "${id}" not found`);
  }
  return element as T;
}

/**
 * Get element by ID or null
 * @param id - Element ID
 */
export function getElementByIdOrNull<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}
