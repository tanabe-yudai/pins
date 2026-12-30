/**
 * Registration page (index.html)
 */
import {
  initMap,
  createOrderMarker,
  createOrderPopup,
  createTextPopup,
  getMapProvider,
  reverseGeocode,
  getCurrentPosition,
} from '../lib/map';
import type { MapMarker, MapView } from '../lib/plugin';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import { APP_LABELS } from '../lib/config';
import { initPage } from '../lib/page';
import type { Coordinate, Order, CreateOrderRequest } from '../types';

// State
let map: MapView;
let markers: MapMarker[] = [];
let tempMarker: MapMarker | null = null;
let currentLocationMarker: MapMarker | null = null;
let selectedCoordinates: Coordinate | null = null;

/**
 * Load existing orders on map
 */
async function loadOrders(): Promise<void> {
  try {
    const orders = await api.getOrders();

    // Clear existing markers
    markers.forEach(marker => marker.remove());
    markers = [];

    // Add markers for each order
    orders.forEach((order: Order) => {
      const marker = createOrderMarker(order, map, { radius: 8 });
      marker.addPopup(createOrderPopup(order), 'on-click');
      markers.push(marker);
    });
  } catch (error) {
    console.error('Error loading orders:', error);
    toast.error('案件の読み込みに失敗しました');
  }
}

/**
 * Handle map click to set address
 */
async function handleMapClick(position: Coordinate): Promise<void> {
  selectedCoordinates = position;

  // Remove previous temporary marker if exists
  if (tempMarker) {
    tempMarker.remove();
  }

  // Add temporary marker
  tempMarker = map.addMarker({ position, title: '住所を取得中...' });

  // Reverse geocode to get address
  const address = await reverseGeocode(position);

  // Update form with address
  getElementById<HTMLInputElement>('address').value = address;

  // Update marker title
  tempMarker.setTitle(address);

  // Show the address on the map
  tempMarker.addPopup(createTextPopup(address), 'now');

  toast.success('地図から住所を設定しました');
}

/**
 * Get current location and center map
 */
async function handleGetCurrentLocation(): Promise<void> {
  try {
    toast.info('現在地を取得中...');

    const position = await getCurrentPosition();

    // Remove previous current location marker if exists
    if (currentLocationMarker) {
      currentLocationMarker.remove();
    }

    // Center map on current location
    map.moveTo(position, 18);

    // Add marker for current location
    currentLocationMarker = map.addMarker({
      position,
      title: '現在地',
      dot: { color: '#4285F4', radius: 8, opacity: 1 },
    });

    toast.success('現在地を取得しました');
  } catch (error) {
    console.error('Error getting current location:', error);
    if (error instanceof GeolocationPositionError) {
      switch (error.code) {
        case error.PERMISSION_DENIED:
          toast.error('位置情報の使用が許可されていません');
          break;
        case error.POSITION_UNAVAILABLE:
          toast.error('位置情報が利用できません');
          break;
        case error.TIMEOUT:
          toast.error('位置情報の取得がタイムアウトしました');
          break;
        default:
          toast.error('位置情報の取得に失敗しました');
      }
    } else {
      toast.error('位置情報の取得に失敗しました');
    }
  }
}

/**
 * Handle form submission
 */
async function handleFormSubmit(e: Event): Promise<void> {
  e.preventDefault();

  const address = getElementById<HTMLInputElement>('address').value.trim();

  if (!address) {
    toast.warning('住所を入力してください');
    return;
  }

  if (!selectedCoordinates) {
    toast.warning('地図をクリックして配達先の位置を指定してください');
    return;
  }

  const amountStr = getElementById<HTMLInputElement>('amount').value.trim();

  const formData: CreateOrderRequest = {
    customer_name: getElementById<HTMLInputElement>('customerName').value.trim() || null,
    address,
    lat: selectedCoordinates.lat,
    lng: selectedCoordinates.lng,
    amount: amountStr !== '' ? parseInt(amountStr) : null,
    eta: getElementById<HTMLInputElement>('eta').value || null,
    note: getElementById<HTMLTextAreaElement>('note').value || null,
  };

  try {
    await api.createOrder(formData);
    toast.success('案件を登録しました');
    getElementById<HTMLFormElement>('orderForm').reset();
    setDefaultETA();

    // Clear selected coordinates
    selectedCoordinates = null;

    // Remove temporary marker
    if (tempMarker) {
      tempMarker.remove();
      tempMarker = null;
    }

    loadOrders();
  } catch (error) {
    console.error('Error creating order:', error);
    toast.error('案件の登録に失敗しました');
  }
}

/**
 * Set default ETA to 30 minutes from now
 */
function setDefaultETA(): void {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 30);
  // Use local timezone components (toISOString() returns UTC which causes offset in JST)
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  getElementById<HTMLInputElement>('eta').value = `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  await initPage(APP_LABELS.pageMapRegister);

  try {
    // Try to get current location for initial map center
    let initialCenter: Coordinate | undefined;
    try {
      initialCenter = await getCurrentPosition();
    } catch {
      // Silently fall back to default center if geolocation fails
      console.warn('Using default map center (geolocation unavailable)');
    }

    // Initialize map with current location or default center
    map = await initMap('map', { center: initialCenter });

    // Event listeners
    getElementById('orderForm').addEventListener('submit', handleFormSubmit);
    map.onClick(handleMapClick);

    // Add current location button
    const locationButton = document.createElement('button');
    locationButton.textContent = '📍 現在地';
    locationButton.className = 'btn-current-location';
    locationButton.style.cssText = `
      background-color: white;
      border: 2px solid #ccc;
      border-radius: 4px;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
      cursor: pointer;
      margin: 10px;
      padding: 10px;
      font-size: 14px;
      font-weight: bold;
    `;
    locationButton.addEventListener('click', handleGetCurrentLocation);

    // Add button to map
    map.addButton(locationButton);

    // Initial setup
    setDefaultETA();
    loadOrders();
  } catch (error) {
    console.error('Error initializing map:', error);
    toast.error(`地図の初期化に失敗しました。${getMapProvider().errorHint ?? ''}`);
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
