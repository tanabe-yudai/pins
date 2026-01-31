/**
 * Orders list page (orders.html)
 */
import { initMap, createOrderMarker, createOrderInfoWindow, fitMapBounds } from '../lib/googleMap';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import { formatCurrency, formatDate } from '../lib/utils';
import { STATUS_LABELS, AUTO_REFRESH_INTERVAL } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle, APP_LABELS } from '../lib/config';
import { initIcons } from '../lib/icons';
import { requireAuth } from '../lib/authGuard';
import { auth } from '../lib/auth';
import type { Order, OrderStatus } from '../types';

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
 * Status priority for sorting (lower number = higher priority)
 */
const STATUS_PRIORITY: Record<OrderStatus, number> = {
  pending: 1,
  delivering: 2,
  delivered: 3,
  completed: 4,
};

/**
 * Filter orders by current filter
 */
function getFilteredOrders(): Order[] {
  const filtered =
    currentFilter === 'all' ? allOrders : allOrders.filter(order => order.status === currentFilter);

  // Sort by status priority, then by ETA
  return filtered.sort((a, b) => {
    // First, sort by status priority
    const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (statusDiff !== 0) return statusDiff;

    // If same status, sort by ETA (earlier first)
    if (!a.eta && !b.eta) return 0;
    if (!a.eta) return 1;
    if (!b.eta) return -1;
    return new Date(a.eta).getTime() - new Date(b.eta).getTime();
  });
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
      if (orderId) {
        await handleDeleteOrder(orderId);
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
 * Handle order deletion
 */
async function handleDeleteOrder(orderId: string): Promise<void> {
  if (!confirm('この案件を削除してもよろしいですか？')) {
    return;
  }

  try {
    await api.deleteOrder(orderId);
    toast.success('案件を削除しました');
    await loadOrders();
  } catch (error) {
    console.error('Error deleting order:', error);
    toast.error('案件の削除に失敗しました');
  }
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  // Initialize theme
  initTheme();
  initSiteTitle(APP_LABELS.pageOrderList);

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

  // Initialize Lucide icons
  initIcons();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
