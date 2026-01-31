/**
 * Registration page (index.html)
 */
import {
  initMap,
  createOrderMarker,
  createOrderInfoWindow,
  reverseGeocode,
  getCurrentPosition,
} from '../lib/googleMap';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import { initTheme, toggleTheme } from '../lib/theme';
import { initIcons } from '../lib/icons';
import { initSiteTitle, APP_LABELS } from '../lib/config';
import { requireAuth } from '../lib/authGuard';
import { auth } from '../lib/auth';
import type { Order, CreateOrderRequest } from '../types';

// State
let map: google.maps.Map;
let markers: google.maps.Marker[] = [];
let tempMarker: google.maps.Marker | null = null;
let currentLocationMarker: google.maps.Marker | null = null;
let selectedCoordinates: { lat: number; lng: number } | null = null;

/**
 * Load existing orders on map
 */
async function loadOrders(): Promise<void> {
  try {
    const orders = await api.getOrders();

    // Clear existing markers
    markers.forEach(marker => marker.setMap(null));
    markers = [];

    // Add markers for each order
    orders.forEach((order: Order) => {
      const marker = createOrderMarker(order, map, { radius: 8 });
      const infoWindow = new google.maps.InfoWindow({
        content: createOrderInfoWindow(order),
      });

      marker.addListener('click', () => {
        infoWindow.open(map, marker);
      });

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
async function handleMapClick(event: google.maps.MapMouseEvent): Promise<void> {
  if (!event.latLng) return;

  const lat = event.latLng.lat();
  const lng = event.latLng.lng();

  // Store coordinates
  selectedCoordinates = { lat, lng };

  // Remove previous temporary marker if exists
  if (tempMarker) {
    tempMarker.setMap(null);
  }

  // Add temporary marker
  tempMarker = new google.maps.Marker({
    position: { lat, lng },
    map,
    title: '住所を取得中...',
    animation: google.maps.Animation.DROP,
  });

  // Reverse geocode to get address
  const address = await reverseGeocode(lat, lng);

  // Update form with address
  getElementById<HTMLInputElement>('address').value = address;

  // Update marker title
  tempMarker.setTitle(address);

  // Show info window
  const infoWindow = new google.maps.InfoWindow({
    content: address,
  });
  infoWindow.open(map, tempMarker);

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
      currentLocationMarker.setMap(null);
    }

    // Center map on current location
    map.setCenter({ lat: position.lat, lng: position.lng });
    map.setZoom(18);

    // Add marker for current location
    currentLocationMarker = new google.maps.Marker({
      position: { lat: position.lat, lng: position.lng },
      map,
      title: '現在地',
      icon: {
        path: google.maps.SymbolPath.CIRCLE,
        fillColor: '#4285F4',
        fillOpacity: 1,
        strokeColor: '#ffffff',
        strokeWeight: 2,
        scale: 8,
      },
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
      tempMarker.setMap(null);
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
  // Initialize theme and site title
  initTheme();
  initSiteTitle(APP_LABELS.pageMapRegister);

  const user = await requireAuth();
  const userDisplay = document.getElementById('userDisplay');
  if (userDisplay && user) {
    userDisplay.textContent = user.name || user.email;
  }

  // Logout button
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      await auth.logout();
      window.location.href = '/login.html';
    });
  }

  // Theme toggle button
  const themeToggle = getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  try {
    // Try to get current location for initial map center
    let initialCenter: { lat: number; lng: number } | undefined;
    try {
      initialCenter = await getCurrentPosition();
    } catch {
      // Silently fall back to default center if geolocation fails
      console.log('Using default map center (geolocation unavailable)');
    }

    // Initialize map with current location or default center
    map = await initMap('map', { center: initialCenter });

    // Event listeners
    getElementById('orderForm').addEventListener('submit', handleFormSubmit);
    map.addListener('click', handleMapClick);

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
    map.controls[google.maps.ControlPosition.TOP_RIGHT].push(locationButton);

    // Initial setup
    setDefaultETA();
    loadOrders();
  } catch (error) {
    console.error('Error initializing map:', error);
    toast.error('地図の初期化に失敗しました。Google Maps APIキーを確認してください。');
  }

  // Initialize Lucide icons
  initIcons();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
