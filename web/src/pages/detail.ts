/**
 * Detail page (detail.html)
 */
import { initMap, createOrderMarker, reverseGeocode } from '../lib/googleMap';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, openNavigation, formatCurrency, formatDate } from '../lib/utils';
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

// Edit mode state
let isEditMode = false;
let originalOrder: OrderWithHistory | null = null;

// Map state for edit mode
let detailMap: google.maps.Map | null = null;
let editMarker: google.maps.Marker | null = null;
let selectedCoordinates: { lat: number; lng: number } | null = null;
let mapClickListener: google.maps.MapsEventListener | null = null;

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
 * Format ETA for datetime-local input
 */
function formatEtaForInput(eta: string | null | undefined): string {
  if (!eta) return '';
  const date = new Date(eta);
  if (isNaN(date.getTime())) return '';
  // Format: YYYY-MM-DDTHH:MM
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Escape HTML to prevent XSS in input values
 */
function escapeHtml(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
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

      <!-- Customer Name -->
      <div class="detail-row view-mode" ${!order.customer_name ? 'style="display: none;"' : ''}>
        <div class="detail-label">お客様名</div>
        <div class="detail-value">${escapeHtml(order.customer_name)}</div>
      </div>
      <div class="detail-row edit-mode">
        <div class="detail-label"><label for="editCustomerName">お客様名</label></div>
        <div class="detail-value">
          <input type="text" id="editCustomerName" value="${escapeHtml(order.customer_name)}" placeholder="お客様名">
        </div>
      </div>

      <!-- Address -->
      <div class="detail-row view-mode">
        <div class="detail-label">住所</div>
        <div class="detail-value">${escapeHtml(order.address)}</div>
      </div>
      <div class="detail-row edit-mode">
        <div class="detail-label"><label for="editAddress">住所 <span class="required">*</span></label></div>
        <div class="detail-value">
          <input type="text" id="editAddress" value="${escapeHtml(order.address)}" placeholder="住所" required>
        </div>
      </div>

      <!-- Amount -->
      <div class="detail-row view-mode">
        <div class="detail-label">金額</div>
        <div class="detail-value">${formatCurrency(order.amount)}</div>
      </div>
      <div class="detail-row edit-mode">
        <div class="detail-label"><label for="editAmount">金額</label></div>
        <div class="detail-value">
          <input type="number" id="editAmount" value="${order.amount ?? ''}" placeholder="金額" min="0">
        </div>
      </div>

      <!-- ETA -->
      <div class="detail-row view-mode">
        <div class="detail-label">配達予定時刻</div>
        <div class="detail-value">${formatDate(order.eta)}</div>
      </div>
      <div class="detail-row edit-mode">
        <div class="detail-label"><label for="editEta">配達予定時刻</label></div>
        <div class="detail-value">
          <input type="datetime-local" id="editEta" value="${formatEtaForInput(order.eta)}">
        </div>
      </div>

      <!-- Note -->
      <div class="detail-row view-mode" ${!order.note ? 'style="display: none;"' : ''}>
        <div class="detail-label">備考</div>
        <div class="detail-value">${escapeHtml(order.note)}</div>
      </div>
      <div class="detail-row edit-mode">
        <div class="detail-label"><label for="editNote">備考</label></div>
        <div class="detail-value">
          <textarea id="editNote" rows="3" placeholder="備考">${escapeHtml(order.note)}</textarea>
        </div>
      </div>

      <!-- Created/Updated (view only) -->
      <div class="detail-row view-mode">
        <div class="detail-label">作成日時</div>
        <div class="detail-value">${formatDate(order.created_at)}</div>
      </div>

      <div class="detail-row view-mode">
        <div class="detail-label">更新日時</div>
        <div class="detail-value">${formatDate(order.updated_at)}</div>
      </div>

      <!-- Action buttons -->
      <div class="detail-actions view-mode">
        <button id="editButton" class="btn-edit">✏️ 編集</button>
        <button id="navButton" class="btn-primary">🗺️ ナビ</button>
        <button id="deleteButton" class="btn-danger">🗑️ 削除</button>
      </div>

      <div class="detail-actions edit-mode">
        <button id="saveButton" class="btn-save">
          💾 保存
        </button>
        <button id="cancelEditButton" class="btn-cancel">
          ✕ キャンセル
        </button>
      </div>
    </div>

    <div class="detail-section">
      <h3>地図</h3>
      <p class="map-edit-hint edit-mode" style="margin-top: 0.5rem; color: var(--color-text-secondary, #666); font-size: 0.9rem;">
        📍 地図をクリックして住所を設定できます
      </p>
      <div id="map" style="height: 400px; margin-top: 1rem;"></div>
    </div>

    <div class="detail-section">
      <h3>ステータス履歴</h3>
      <div id="historyList"></div>
    </div>
  `;

  setSanitizedContent(getElementById('orderDetail'), detailHtml);

  // Initialize edit mode display
  updateUIForMode();

  // Add event listener to edit button
  const editButton = getElementById<HTMLButtonElement>('editButton');
  editButton.addEventListener('click', enterEditMode);

  // Add event listener to save button
  const saveButton = getElementById<HTMLButtonElement>('saveButton');
  saveButton.addEventListener('click', handleSave);

  // Add event listener to cancel button
  const cancelEditButton = getElementById<HTMLButtonElement>('cancelEditButton');
  cancelEditButton.addEventListener('click', exitEditMode);

  // Add event listener to navigation button
  const navButton = getElementById<HTMLButtonElement>('navButton');
  navButton.addEventListener('click', openNavigationForOrder);

  // Add event listener to delete button
  const deleteButton = getElementById<HTMLButtonElement>('deleteButton');
  deleteButton.addEventListener('click', handleDeleteOrder);

  // Initialize map and add marker (only if coordinates are not default 0,0)
  if (order.lat !== 0 && order.lng !== 0) {
    try {
      detailMap = await initMap('map', { center: { lat: order.lat, lng: order.lng }, zoom: 15 });
      const marker = createOrderMarker(order, detailMap, { radius: 12 });

      const infoWindow = new google.maps.InfoWindow({
        content: order.address,
      });
      infoWindow.open(detailMap, marker);
    } catch (error) {
      console.error('Error initializing map:', error);
      toast.error('地図の初期化に失敗しました');
    }
  } else {
    // Hide map for address-only orders (coordinates are 0,0)
    detailMap = null;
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
 * Handle map click to set address in edit mode
 */
async function handleMapClickForEdit(event: google.maps.MapMouseEvent): Promise<void> {
  if (!isEditMode || !event.latLng || !detailMap) return;

  const lat = event.latLng.lat();
  const lng = event.latLng.lng();

  // Store coordinates
  selectedCoordinates = { lat, lng };

  // Remove previous edit marker if exists
  if (editMarker) {
    editMarker.setMap(null);
  }

  // Add new marker at clicked position
  editMarker = new google.maps.Marker({
    position: { lat, lng },
    map: detailMap,
    title: '住所を取得中...',
    animation: google.maps.Animation.DROP,
    icon: {
      path: google.maps.SymbolPath.CIRCLE,
      fillColor: '#e74c3c',
      fillOpacity: 1,
      strokeColor: '#ffffff',
      strokeWeight: 2,
      scale: 10,
    },
  });

  // Reverse geocode to get address
  try {
    const address = await reverseGeocode(lat, lng);

    // Update address input
    getElementById<HTMLInputElement>('editAddress').value = address;

    // Update marker title
    if (editMarker) {
      editMarker.setTitle(address);
    }

    // Show info window
    const infoWindow = new google.maps.InfoWindow({
      content: `<div style="color: #333;">${address}</div>`,
    });
    infoWindow.open(detailMap, editMarker);

    toast.success('地図から住所を設定しました');
  } catch (error) {
    console.error('Reverse geocoding error:', error);
    toast.warning('住所の取得に失敗しました。座標のみ設定します。');
  }
}

/**
 * Update UI based on current mode (view/edit)
 */
function updateUIForMode(): void {
  const viewElements = document.querySelectorAll('.view-mode');
  const editElements = document.querySelectorAll('.edit-mode');

  viewElements.forEach(el => {
    (el as HTMLElement).style.display = isEditMode ? 'none' : '';
  });

  editElements.forEach(el => {
    (el as HTMLElement).style.display = isEditMode ? 'grid' : 'none';
  });

  // For action buttons, use flex instead of grid
  const editActions = document.querySelector('.detail-actions.edit-mode') as HTMLElement;
  if (editActions) {
    editActions.style.display = isEditMode ? 'flex' : 'none';
  }

  // Manage map click listener for edit mode
  if (detailMap) {
    if (isEditMode) {
      // Add click listener for edit mode
      if (!mapClickListener) {
        mapClickListener = detailMap.addListener('click', handleMapClickForEdit);
      }
    } else {
      // Remove click listener when exiting edit mode
      if (mapClickListener) {
        google.maps.event.removeListener(mapClickListener);
        mapClickListener = null;
      }
      // Remove edit marker
      if (editMarker) {
        editMarker.setMap(null);
        editMarker = null;
      }
      selectedCoordinates = null;
    }
  }
}

/**
 * Enter edit mode
 */
function enterEditMode(): void {
  if (!currentOrder) return;

  isEditMode = true;
  originalOrder = structuredClone(currentOrder);
  updateUIForMode();
}

/**
 * Exit edit mode (cancel)
 */
function exitEditMode(): void {
  isEditMode = false;
  originalOrder = null;
  updateUIForMode();
}

/**
 * Validate form inputs
 */
function validateForm(): boolean {
  const address = getElementById<HTMLInputElement>('editAddress').value.trim();

  if (!address) {
    toast.warning('住所を入力してください');
    getElementById<HTMLInputElement>('editAddress').focus();
    return false;
  }

  const amountStr = getElementById<HTMLInputElement>('editAmount').value;
  if (amountStr) {
    const amount = parseInt(amountStr, 10);
    if (isNaN(amount) || amount < 0) {
      toast.warning('金額は0以上の数値を入力してください');
      getElementById<HTMLInputElement>('editAmount').focus();
      return false;
    }
  }

  return true;
}

/**
 * Handle save action
 */
async function handleSave(): Promise<void> {
  if (!orderId || !originalOrder) return;

  if (!validateForm()) return;

  const newAddress = getElementById<HTMLInputElement>('editAddress').value.trim();
  const originalAddress = originalOrder.address;

  let lat = originalOrder.lat;
  let lng = originalOrder.lng;

  // Use coordinates from map click if available
  if (selectedCoordinates) {
    lat = selectedCoordinates.lat;
    lng = selectedCoordinates.lng;
  } else if (newAddress !== originalAddress) {
    // Re-geocode if address changed (and no map click)
    try {
      toast.info('住所を座標に変換中...');
      const result = await api.geocode(newAddress);
      lat = result.lat;
      lng = result.lng;
    } catch (error) {
      console.error('Geocoding error:', error);
      toast.warning('座標の取得に失敗しました。住所のみ更新します。');
      // Keep original coordinates if geocoding fails
    }
  }

  const customerName = getElementById<HTMLInputElement>('editCustomerName').value.trim();
  const amountStr = getElementById<HTMLInputElement>('editAmount').value;
  const eta = getElementById<HTMLInputElement>('editEta').value;
  const note = getElementById<HTMLTextAreaElement>('editNote').value.trim();

  const updateData = {
    customer_name: customerName || null,
    address: newAddress,
    lat,
    lng,
    amount: amountStr ? parseInt(amountStr, 10) : null,
    eta: eta || null,
    note: note || null,
  };

  try {
    await api.updateOrder(orderId, updateData);
    toast.success('案件を更新しました');
    isEditMode = false;
    originalOrder = null;
    // Reload to show updated data
    await loadOrderDetail();
  } catch (error) {
    console.error('Update error:', error);
    toast.error('更新に失敗しました');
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
