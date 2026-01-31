/**
 * Detail page (detail.html)
 */
import { initMap, createOrderMarker } from '../lib/googleMap';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, openNavigation, formatCurrency, formatDate } from '../lib/utils';
import { STATUS_LABELS } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle, APP_LABELS } from '../lib/config';
import { initIcons } from '../lib/icons';
import { requireAuth } from '../lib/authGuard';
import { auth } from '../lib/auth';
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

      ${
        order.customer_name
          ? `
      <div class="detail-row">
        <div class="detail-label">お客様名</div>
        <div class="detail-value">${order.customer_name}</div>
      </div>
      `
          : ''
      }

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

      <div style="margin-top: 1.5rem; display: flex; gap: 0.5rem;">
        <button id="navButton" class="btn-primary">
          🗺️ ナビゲーションを起動
        </button>
        <button id="deleteButton" style="background: #dc3545; color: white; border: none; padding: 0.75rem 1.5rem; border-radius: 0.5rem; cursor: pointer; font-size: 1rem; font-weight: 500;">
          🗑️ 削除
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

  // Add event listener to delete button
  const deleteButton = getElementById<HTMLButtonElement>('deleteButton');
  deleteButton.addEventListener('click', handleDeleteOrder);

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
    .map(item => {
      const change =
        item.received_amount && order.amount ? item.received_amount - order.amount : null;
      return `
      <div class="history-item">
        <div class="history-status">
          <span class="status-badge ${item.status}">${STATUS_LABELS[item.status]}</span>
        </div>
        ${item.note ? `<div style="margin-top: 0.5rem;">${item.note}</div>` : ''}
        ${
          item.received_amount
            ? `
        <div style="margin-top: 0.5rem; padding: 0.5rem; background: #f0f8ff; border-radius: 4px;">
          <div style="font-size: 0.9rem; color: #555;">💴 受取金額: ¥${item.received_amount.toLocaleString()}</div>
          ${
            change !== null
              ? `<div style="font-size: 0.9rem; font-weight: 600; color: ${change >= 0 ? '#27ae60' : '#e74c3c'};">お釣り: ¥${change.toLocaleString()}</div>`
              : ''
          }
        </div>
        `
            : ''
        }
        <div class="history-time">${formatDate(item.changed_at)}</div>
      </div>
    `;
    })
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
 * Handle order deletion
 */
async function handleDeleteOrder(): Promise<void> {
  if (!orderId) return;

  if (!confirm('この案件を削除してもよろしいですか？')) {
    return;
  }

  try {
    await api.deleteOrder(orderId);
    toast.success('案件を削除しました');
    // Redirect to orders list after deletion
    window.location.href = 'orders.html';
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
  initSiteTitle(APP_LABELS.pageOrderDetail);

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

  loadOrderDetail();

  // Initialize Lucide icons
  initIcons();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
