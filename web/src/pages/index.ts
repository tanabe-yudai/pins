/**
 * Registration page (index.html)
 */
import 'leaflet/dist/leaflet.css';
import type { Map as LeafletMap, Marker, CircleMarker } from 'leaflet';
import { initMap, createOrderMarker, createOrderPopup, clearMarkers, L } from '../lib/map';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import type { Order, CreateOrderRequest } from '../types';

// State
let map: LeafletMap;
let markers: CircleMarker[] = [];
let tempMarker: Marker | null = null;

/**
 * Load existing orders on map
 */
async function loadOrders(): Promise<void> {
  try {
    const orders = await api.getOrders();

    // Clear existing markers
    clearMarkers(markers, map);
    markers = [];

    // Add markers for each order
    orders.forEach((order: Order) => {
      const marker = createOrderMarker(order, map, { radius: 8 });
      marker.bindPopup(createOrderPopup(order));
      markers.push(marker);
    });
  } catch (error) {
    console.error('Error loading orders:', error);
    toast.error('案件の読み込みに失敗しました');
  }
}

/**
 * Handle geocoding button click
 */
async function handleGeocode(): Promise<void> {
  const addressInput = getElementById<HTMLInputElement>('address');
  const address = addressInput.value;

  if (!address) {
    toast.warning('住所を入力してください');
    return;
  }

  const btn = getElementById<HTMLButtonElement>('geocodeBtn');
  btn.textContent = '検索中...';
  btn.disabled = true;

  try {
    const result = await api.geocode(address);
    getElementById<HTMLInputElement>('lat').value = String(result.lat);
    getElementById<HTMLInputElement>('lng').value = String(result.lng);

    // Update map view
    map.setView([result.lat, result.lng], 15);

    // Remove previous temporary marker if exists
    if (tempMarker) {
      map.removeLayer(tempMarker);
    }

    // Add temporary marker
    tempMarker = L.marker([result.lat, result.lng])
      .addTo(map)
      .bindPopup(address)
      .openPopup();

    toast.success('ジオコーディング成功');
  } catch (error) {
    console.error('Geocoding error:', error);
    toast.error('ジオコーディングに失敗しました');
  } finally {
    btn.textContent = 'ジオコーディング';
    btn.disabled = false;
  }
}

/**
 * Handle map click to set coordinates
 */
function handleMapClick(e: L.LeafletMouseEvent): void {
  getElementById<HTMLInputElement>('lat').value = e.latlng.lat.toFixed(6);
  getElementById<HTMLInputElement>('lng').value = e.latlng.lng.toFixed(6);

  // Remove previous temporary marker if exists
  if (tempMarker) {
    map.removeLayer(tempMarker);
  }

  tempMarker = L.marker([e.latlng.lat, e.latlng.lng])
    .addTo(map)
    .bindPopup('選択位置')
    .openPopup();
}

/**
 * Handle form submission
 */
async function handleFormSubmit(e: Event): Promise<void> {
  e.preventDefault();

  const lat = parseFloat(getElementById<HTMLInputElement>('lat').value);
  const lng = parseFloat(getElementById<HTMLInputElement>('lng').value);

  // Validate lat/lng are required
  if (isNaN(lat) || isNaN(lng)) {
    toast.warning('地図をクリックするかジオコーディングで位置を指定してください');
    return;
  }

  const formData: CreateOrderRequest = {
    address: getElementById<HTMLInputElement>('address').value || '',
    lat,
    lng,
    amount: parseInt(getElementById<HTMLInputElement>('amount').value) || null,
    eta: getElementById<HTMLInputElement>('eta').value || null,
    duration: parseInt(getElementById<HTMLInputElement>('duration').value) || null,
    note: getElementById<HTMLTextAreaElement>('note').value || null
  };

  try {
    await api.createOrder(formData);
    toast.success('案件を登録しました');
    getElementById<HTMLFormElement>('orderForm').reset();
    setDefaultETA();

    // Remove temporary marker
    if (tempMarker) {
      map.removeLayer(tempMarker);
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
  getElementById<HTMLInputElement>('eta').value = now.toISOString().slice(0, 16);
}

/**
 * Initialize page
 */
function init(): void {
  // Initialize map
  map = initMap('map');

  // Event listeners
  getElementById('geocodeBtn').addEventListener('click', handleGeocode);
  getElementById('orderForm').addEventListener('submit', handleFormSubmit);
  map.on('click', handleMapClick);

  // Initial setup
  setDefaultETA();
  loadOrders();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
