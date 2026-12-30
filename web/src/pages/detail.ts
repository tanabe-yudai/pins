/**
 * Detail page (detail.html)
 */
import { initMap, createPinMarker, createTextPopup, openNavigation } from '../lib/map';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { confirmAndDeletePin } from '../lib/pins';
import { getElementById, formatDate, showEmptyState } from '../lib/utils';
import { setSanitizedContent } from '../lib/sanitize';
import { initPage } from '../lib/page';
import { getUseCase } from '../lib/useCase';
import type { PinWithHistory } from '../types';

// Get pin ID from URL
const urlParams = new URLSearchParams(window.location.search);
const pinId = urlParams.get('id');

// Store current pin data to avoid redundant API calls
let currentPin: PinWithHistory | null = null;

/**
 * Load pin details
 */
async function loadPinDetail(): Promise<void> {
  if (!pinId) {
    window.location.href = 'orders.html';
    return;
  }

  try {
    currentPin = await api.getPin(pinId);
    await displayPinDetail(currentPin);
  } catch (error) {
    console.error('Error loading pin:', error);
    toast.error(`${getUseCase().words.item}の読み込みに失敗しました`);
    window.location.href = 'orders.html';
  }
}

/**
 * Display pin details
 */
async function displayPinDetail(pin: PinWithHistory): Promise<void> {
  const useCase = getUseCase();
  const detailHtml = `
    <div class="detail-section">
      <div class="detail-header">
        <h2>${useCase.words.item} #${pin.id}</h2>
        <span class="status-badge ${pin.status}">${useCase.statuses[pin.status]?.label ?? pin.status}</span>
      </div>

      ${
        pin.customer_name
          ? `
      <div class="detail-row">
        <div class="detail-label">${useCase.words.person}</div>
        <div class="detail-value">${pin.customer_name}</div>
      </div>
      `
          : ''
      }

      <div class="detail-row">
        <div class="detail-label">住所</div>
        <div class="detail-value">${pin.address}</div>
      </div>

      ${useCase.detailHtml(pin)}

      ${
        pin.note
          ? `
        <div class="detail-row">
          <div class="detail-label">備考</div>
          <div class="detail-value">${pin.note}</div>
        </div>
      `
          : ''
      }

      <div class="detail-row">
        <div class="detail-label">作成日時</div>
        <div class="detail-value">${formatDate(pin.created_at)}</div>
      </div>

      <div class="detail-row">
        <div class="detail-label">更新日時</div>
        <div class="detail-value">${formatDate(pin.updated_at)}</div>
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
  navButton.addEventListener('click', openNavigationForPin);

  // Add event listener to delete button
  const deleteButton = getElementById<HTMLButtonElement>('deleteButton');
  deleteButton.addEventListener('click', handleDeletePin);

  // Initialize map and add marker (only if coordinates are not default 0,0)
  if (pin.lat !== 0 && pin.lng !== 0) {
    try {
      const map = await initMap('map', { center: { lat: pin.lat, lng: pin.lng }, zoom: 15 });
      const marker = createPinMarker(pin, map, { radius: 12 });
      marker.addPopup(createTextPopup(pin.address), 'now');
    } catch (error) {
      console.error('Error initializing map:', error);
      toast.error('地図の初期化に失敗しました');
    }
  } else {
    // Hide map for address-only pins (coordinates are 0,0)
    const mapElement = getElementById('map');
    mapElement.style.display = 'none';
    const mapSection = mapElement.parentElement;
    if (mapSection) {
      mapSection.style.display = 'none';
    }
  }

  // Display history
  const historyHtml = pin.history
    .map(
      item => `
      <div class="history-item">
        <div class="history-status">
          <span class="status-badge ${item.status}">${useCase.statuses[item.status]?.label ?? item.status}</span>
        </div>
        ${useCase.historyHtml(item, pin)}
        <div class="history-time">${formatDate(item.changed_at)}</div>
      </div>
    `
    )
    .join('');

  const historyList = getElementById('historyList');
  if (historyHtml) {
    setSanitizedContent(historyList, historyHtml);
  } else {
    showEmptyState(historyList, '履歴がありません');
  }
}

/**
 * Open navigation - uses stored pin data to avoid redundant API call
 */
function openNavigationForPin(): void {
  if (currentPin) {
    // Use address for navigation (works for both address-only and coordinate pins)
    openNavigation(currentPin.address);
  } else {
    toast.warning('注文情報の読み込み中です。しばらくお待ちください。');
  }
}

/**
 * Delete the pin and go back to the list
 */
async function handleDeletePin(): Promise<void> {
  if (pinId && (await confirmAndDeletePin(pinId))) {
    window.location.href = 'orders.html';
  }
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  await initPage(useCase => useCase.titles.detail);
  getElementById('backLink').textContent = `← ${getUseCase().words.item}一覧に戻る`;

  loadPinDetail();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
