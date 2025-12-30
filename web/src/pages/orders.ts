/**
 * Orders list page (orders.html)
 */
import 'leaflet/dist/leaflet.css';
import type { Map as LeafletMap, CircleMarker } from 'leaflet';
import { initMap, createOrderMarker, createOrderPopup, clearMarkers, fitMapBounds } from '../lib/map';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import { formatCurrency, formatDate, formatDuration } from '../lib/utils';
import { STATUS_LABELS, AUTO_REFRESH_INTERVAL } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import type { Order } from '../types';

// State
let map: LeafletMap;
let allOrders: Order[] = [];
let currentFilter: string = 'all';
let markers: CircleMarker[] = [];

/**
 * Load orders from API
 */
async function loadOrders(): Promise<void> {
  try {
    allOrders = await api.getOrders();
    displayOrders();
    displayMap();
  } catch (error) {
    console.error('Error loading orders:', error);
    toast.error('案件の読み込みに失敗しました');
  }
}

/**
 * Filter orders by current filter
 */
function getFilteredOrders(): Order[] {
  return currentFilter === 'all'
    ? allOrders
    : allOrders.filter((order) => order.status === currentFilter);
}

/**
 * Display orders list
 */
function displayOrders(): void {
  const filteredOrders = getFilteredOrders();
  const ordersList = getElementById('ordersList');

  if (filteredOrders.length === 0) {
    ordersList.textContent = '';
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'empty-state';
    emptyDiv.textContent = '案件がありません';
    ordersList.appendChild(emptyDiv);
    return;
  }

  const html = filteredOrders
    .map(
      (order) => `
      <div class="order-card status-${order.status}" data-order-id="${order.id}">
        <div class="order-header">
          <span class="order-id">#${order.id}</span>
          <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
        </div>
        <div class="order-address">${order.address}</div>
        <div class="order-meta">
          <span>💰 ${formatCurrency(order.amount)}</span>
          <span>🕐 ${formatDate(order.eta)}</span>
          ${order.duration ? `<span>⏱️ ${formatDuration(order.duration)}</span>` : ''}
        </div>
        ${order.note ? `<div style="margin-top: 0.5rem; font-size: 0.9rem; color: #777;">📝 ${order.note}</div>` : ''}
      </div>
    `
    )
    .join('');

  setSanitizedContent(ordersList, html);

  // Add event listeners to order cards
  document.querySelectorAll('.order-card').forEach((card) => {
    card.addEventListener('click', () => {
      const orderId = card.getAttribute('data-order-id');
      if (orderId) {
        goToDetail(orderId);
      }
    });
  });
}

/**
 * Display map markers
 */
function displayMap(): void {
  // Clear existing markers
  clearMarkers(markers, map);
  markers = [];

  const filteredOrders = getFilteredOrders();
  if (filteredOrders.length === 0) return;

  const bounds: [number, number][] = [];

  filteredOrders.forEach((order) => {
    const marker = createOrderMarker(order, map);
    marker.bindPopup(createOrderPopup(order, { showDetailButton: true }));

    // Bind click event after popup opens
    marker.on('popupopen', (e) => {
      const popup = e.popup.getElement();
      if (popup) {
        const btn = popup.querySelector('.popup-detail-btn') as HTMLButtonElement | null;
        if (btn) {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-order-id');
            if (id) {
              goToDetail(id);
            }
          });
        }
      }
    });

    markers.push(marker);
    bounds.push([order.lat, order.lng]);
  });

  // Fit map to show all markers
  fitMapBounds(map, bounds);
}

/**
 * Navigate to detail page
 */
function goToDetail(orderId: string): void {
  window.location.href = `detail.html?id=${orderId}`;
}

/**
 * Handle filter button click
 */
function handleFilterClick(e: Event): void {
  const target = e.target as HTMLElement;
  if (!target.classList.contains('filter-btn')) return;

  document.querySelectorAll('.filter-btn').forEach((b) => b.classList.remove('active'));
  target.classList.add('active');
  currentFilter = target.dataset.status || 'all';
  displayOrders();
  displayMap();
}

/**
 * Initialize page
 */
function init(): void {
  // Initialize map
  map = initMap('map');

  // Filter buttons
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', handleFilterClick);
  });

  // Initial load
  loadOrders();

  // Auto-refresh
  setInterval(loadOrders, AUTO_REFRESH_INTERVAL);
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
