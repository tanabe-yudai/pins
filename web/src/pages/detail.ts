/**
 * Detail page (detail.html)
 */
import { initMap, createOrderMarker, createOrderInfoWindow } from '../lib/googleMap';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, openNavigation, formatCurrency, formatDate, formatDuration } from '../lib/utils';
import { STATUS_LABELS } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle } from '../lib/config';
import { initIcons } from '../lib/icons';
import type { OrderWithHistory } from '../types';

// Get order ID from URL
const urlParams = new URLSearchParams(window.location.search);
const orderId = urlParams.get('id');

// Store current order data to avoid redundant API calls
let currentOrder: OrderWithHistory | null = null;

/**
 * Load order details
 */
async function loadOrderDetail(): Promise<void> {
  if (!orderId) {
    window.location.href = 'orders.html';
    return;
  }

  try {
    currentOrder = await api.getOrder(orderId);
    await displayOrderDetail(currentOrder);
  } catch (error) {
    console.error('Error loading order:', error);
    toast.error('案件の読み込みに失敗しました');
    window.location.href = 'orders.html';
  }
}

/**
 * Display order details
 */
async function displayOrderDetail(order: OrderWithHistory): Promise<void> {
  const detailHtml = `
    <div class="detail-section">
      <div class="detail-header">
        <h2>案件 #${order.id}</h2>
        <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
      </div>

      <div class="detail-row">
        <div class="detail-label">住所</div>
        <div class="detail-value">${order.address}</div>
      </div>

      <div class="detail-row">
        <div class="detail-label">金額</div>
        <div class="detail-value">${formatCurrency(order.amount)}</div>
      </div>

      <div class="detail-row">
        <div class="detail-label">配達予定時刻</div>
        <div class="detail-value">${formatDate(order.eta)}</div>
      </div>

      ${
        order.duration
          ? `
        <div class="detail-row">
          <div class="detail-label">所要時間</div>
          <div class="detail-value">${formatDuration(order.duration)}</div>
        </div>
      `
          : ''
      }

      ${
        order.note
          ? `
        <div class="detail-row">
          <div class="detail-label">備考</div>
          <div class="detail-value">${order.note}</div>
        </div>
      `
          : ''
      }

      <div class="detail-row">
        <div class="detail-label">作成日時</div>
        <div class="detail-value">${formatDate(order.created_at)}</div>
      </div>

      <div class="detail-row">
        <div class="detail-label">更新日時</div>
        <div class="detail-value">${formatDate(order.updated_at)}</div>
      </div>

      <div style="margin-top: 1.5rem;">
        <button id="navButton" class="btn-primary">
          🗺️ ナビゲーションを起動
        </button>
      </div>
    </div>

    <div class="detail-section">
      <h3>地図</h3>
      <div id="map" style="height: 400px; margin-top: 1rem;"></div>
    </div>

    <div class="detail-section">
      <h3>ステータス履歴</h3>
      <div id="historyList"></div>
    </div>
  `;

  setSanitizedContent(getElementById('orderDetail'), detailHtml);

  // Add event listener to navigation button
  const navButton = getElementById<HTMLButtonElement>('navButton');
  navButton.addEventListener('click', openNavigationForOrder);

  // Initialize map and add marker (only if coordinates are not default 0,0)
  if (order.lat !== 0 && order.lng !== 0) {
    try {
      const map = await initMap('map', { center: { lat: order.lat, lng: order.lng }, zoom: 15 });
      const marker = createOrderMarker(order, map, { radius: 12 });

      const infoWindow = new google.maps.InfoWindow({
        content: order.address,
      });
      infoWindow.open(map, marker);
    } catch (error) {
      console.error('Error initializing map:', error);
      toast.error('地図の初期化に失敗しました');
    }
  } else {
    // Hide map for address-only orders (coordinates are 0,0)
    const mapElement = getElementById('map');
    mapElement.style.display = 'none';
    const mapSection = mapElement.parentElement;
    if (mapSection) {
      mapSection.style.display = 'none';
    }
  }

  // Display history
  const historyHtml = order.history
    .map(
      (item) => `
      <div class="history-item">
        <div class="history-status">
          <span class="status-badge ${item.status}">${STATUS_LABELS[item.status]}</span>
        </div>
        ${item.note ? `<div style="margin-top: 0.5rem;">${item.note}</div>` : ''}
        <div class="history-time">${formatDate(item.changed_at)}</div>
      </div>
    `
    )
    .join('');

  const historyList = getElementById('historyList');
  if (historyHtml) {
    setSanitizedContent(historyList, historyHtml);
  } else {
    historyList.textContent = '';
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'empty-state';
    emptyDiv.textContent = '履歴がありません';
    historyList.appendChild(emptyDiv);
  }
}

/**
 * Open navigation - uses stored order data to avoid redundant API call
 */
function openNavigationForOrder(): void {
  if (currentOrder) {
    // Use address for navigation (works for both address-only and coordinate orders)
    openNavigation(currentOrder.address);
  } else {
    toast.warning('注文情報の読み込み中です。しばらくお待ちください。');
  }
}

/**
 * Initialize page
 */
function init(): void {
  // Initialize theme
  initTheme();
  initSiteTitle();

  // Theme toggle button
  const themeToggle = getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  loadOrderDetail();

  // Initialize Lucide icons
  initIcons();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
