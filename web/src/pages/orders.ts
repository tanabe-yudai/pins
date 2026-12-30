/**
 * Orders list page (orders.html)
 */
import { initMap, createOrderMarker, createOrderInfoWindow, fitMapBounds } from '../lib/googleMap';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, formatCurrency, formatDate, showEmptyState } from '../lib/utils';
import { confirmAndDeleteOrder, sortOrders } from '../lib/orders';
import { APP_LABELS, STATUS_LABELS, AUTO_REFRESH_INTERVAL } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import { initPage } from '../lib/page';
import type { Order } from '../types';

// State
let map: google.maps.Map;
let allOrders: Order[] = [];
let currentFilter: string = 'all';
let markers: google.maps.Marker[] = [];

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
 * Orders that match the current filter, in display order
 */
function getFilteredOrders(): Order[] {
  return sortOrders(
    currentFilter === 'all' ? allOrders : allOrders.filter(order => order.status === currentFilter)
  );
}

/**
 * Display orders list
 */
function displayOrders(): void {
  const filteredOrders = getFilteredOrders();
  const ordersList = getElementById('ordersList');

  if (filteredOrders.length === 0) {
    showEmptyState(ordersList, '案件がありません');
    return;
  }

  const html = filteredOrders
    .map(
      order => `
      <div class="order-card status-${order.status}" data-order-id="${order.id}">
        <div class="order-header">
          <span class="order-id">#${order.id}</span>
          <div style="display: flex; gap: 0.5rem; align-items: center;">
            <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
            <button class="btn-delete" data-delete="${order.id}" title="削除" style="background: none; border: none; cursor: pointer; font-size: 1.2rem; color: #dc3545; padding: 0.25rem;">🗑️</button>
          </div>
        </div>
        ${order.customer_name ? `<div style="font-weight: 600; font-size: 1.1rem; margin-bottom: 0.25rem;">${order.customer_name}</div>` : ''}
        <div class="order-address">${order.address}</div>
        <div class="order-meta">
          <span>💰 ${formatCurrency(order.amount)}</span>
          <span>🕐 ${formatDate(order.eta)}</span>
        </div>
        ${order.note ? `<div style="margin-top: 0.5rem; font-size: 0.9rem; color: #777;">📝 ${order.note}</div>` : ''}
      </div>
    `
    )
    .join('');

  setSanitizedContent(ordersList, html);

  // Add event listeners to order cards
  document.querySelectorAll('.order-card').forEach(card => {
    card.addEventListener('click', e => {
      // Don't navigate if clicking delete button
      if ((e.target as HTMLElement).closest('.btn-delete')) {
        return;
      }
      const orderId = card.getAttribute('data-order-id');
      if (orderId) {
        goToDetail(orderId);
      }
    });
  });

  // Add event listeners to delete buttons
  document.querySelectorAll<HTMLButtonElement>('.btn-delete').forEach(button => {
    button.addEventListener('click', async e => {
      e.stopPropagation();
      const orderId = button.getAttribute('data-delete');
      if (orderId && (await confirmAndDeleteOrder(orderId))) {
        await loadOrders();
      }
    });
  });
}

/**
 * Display map markers
 */
function displayMap(): void {
  // Clear existing markers
  markers.forEach(marker => marker.setMap(null));
  markers = [];

  const filteredOrders = getFilteredOrders();

  // Add markers for each order
  filteredOrders.forEach(order => {
    const marker = createOrderMarker(order, map);

    const infoWindow = new google.maps.InfoWindow({
      content: createOrderInfoWindow(order, { showDetailButton: true }),
    });

    marker.addListener('click', () => {
      infoWindow.open(map, marker);

      // Add event listener to detail button in info window
      setTimeout(() => {
        const detailBtn = document.querySelector('.popup-detail-btn');
        if (detailBtn) {
          detailBtn.addEventListener('click', () => {
            const orderId = detailBtn.getAttribute('data-order-id');
            if (orderId) {
              goToDetail(orderId);
            }
          });
        }
      }, 100);
    });

    markers.push(marker);
  });

  // Fit bounds to show all markers
  if (markers.length > 0) {
    const positions = filteredOrders.map(order => ({ lat: order.lat, lng: order.lng }));
    fitMapBounds(map, positions);
  }
}

/**
 * Handle filter change
 */
function handleFilterChange(status: string): void {
  currentFilter = status;
  displayOrders();
  displayMap();

  // Update active filter button
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  document.querySelector(`[data-status="${status}"]`)?.classList.add('active');
}

/**
 * Navigate to detail page
 */
function goToDetail(orderId: string): void {
  window.location.href = `detail.html?id=${orderId}`;
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  await initPage(APP_LABELS.pageOrderList);

  try {
    // Initialize map
    map = await initMap('map');

    // Set up filter buttons
    document.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const status = btn.getAttribute('data-status');
        if (status) {
          handleFilterChange(status);
        }
      });
    });

    // Initial load
    loadOrders();

    // Auto-refresh
    setInterval(loadOrders, AUTO_REFRESH_INTERVAL);
  } catch (error) {
    console.error('Error initializing page:', error);
    toast.error('ページの初期化に失敗しました');
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
