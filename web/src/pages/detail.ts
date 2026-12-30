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
import type { User } from '../lib/auth';
import type { HistoryEntry, PinWithHistory } from '../types';

// Get pin ID from URL
const urlParams = new URLSearchParams(window.location.search);
const pinId = urlParams.get('id');

// Store current pin data to avoid redundant API calls
let currentPin: PinWithHistory | null = null;

// Entry of the history that the form corrects, or null if it adds a new one
let editedEntry: HistoryEntry | null = null;

let user: User;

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

    ${
      useCase.entryForm
        ? `
    <div class="detail-section">
      <h3 id="entryFormTitle"></h3>
      <form id="entryForm">
        ${useCase.entryForm.html}
        <button type="submit" class="btn-primary" id="entrySubmit"></button>
        <button type="button" class="btn-entry" id="entryCancel">キャンセル</button>
      </form>
    </div>
    `
        : ''
    }

    <div class="detail-section">
      <h3>${useCase.words.history}</h3>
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

  if (useCase.entryForm) {
    editEntry(null);
    getElementById('entryForm').addEventListener('submit', handleSaveEntry);
    getElementById('entryCancel').addEventListener('click', () => editEntry(null));
  }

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
  const history = useCase.arrangeHistory?.(pin.history) ?? pin.history;
  const historyHtml = history
    .map(
      item => `
      <div class="history-item">
        <div class="history-status">
          <span class="status-badge ${item.status}">${useCase.statuses[item.status]?.label ?? item.status}</span>
        </div>
        ${useCase.historyHtml(item, pin)}
        <div class="history-time">${formatDate(item.changed_at)}</div>
        ${
          useCase.entryForm?.fill
            ? `
        <div class="history-actions">
          <button type="button" class="btn-entry" data-action="edit">修正</button>
          <button type="button" class="btn-entry btn-entry-delete" data-action="delete">削除</button>
        </div>
        `
            : ''
        }
      </div>
    `
    )
    .join('');

  const historyList = getElementById('historyList');
  if (historyHtml) {
    setSanitizedContent(historyList, historyHtml);
    historyList.querySelectorAll('.history-item').forEach((element, index) => {
      const entry = history[index];
      element.querySelector('[data-action=edit]')?.addEventListener('click', () => {
        editEntry(entry);
        getElementById('entryFormTitle').scrollIntoView({ behavior: 'smooth' });
      });
      element
        .querySelector<HTMLButtonElement>('[data-action=delete]')
        ?.addEventListener('click', e => handleDeleteEntry(entry, e.target as HTMLButtonElement));
    });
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
 * Let the form of the use case correct an entry, or add a new one if it is null
 */
function editEntry(entry: HistoryEntry | null): void {
  const { entryForm } = getUseCase();
  if (!entryForm) return;

  editedEntry = entry;
  if (entry) entryForm.fill?.(entry);
  else entryForm.reset(user);
  getElementById('entryFormTitle').textContent = entry ? '記録を修正' : entryForm.title;
  getElementById('entrySubmit').textContent = entry ? '修正を保存' : '記録する';
  getElementById('entryCancel').hidden = !entry;
}

/**
 * Save the entry in the form of the use case
 */
async function handleSaveEntry(e: Event): Promise<void> {
  e.preventDefault();
  const { entryForm } = getUseCase();
  if (!entryForm || !pinId) return;

  const { status, contents } = entryForm.read();
  const edited = editedEntry;
  const button = getElementById<HTMLButtonElement>('entrySubmit');
  button.disabled = true;
  try {
    if (edited) await api.updateHistoryEntry(pinId, edited.id, contents);
    else await api.updateStatus(pinId, status, contents);
  } catch (error) {
    console.error('Error saving entry:', error);
    toast.error(edited ? '修正に失敗しました' : '記録に失敗しました');
    button.disabled = false;
    return;
  }
  toast.success(edited ? '修正しました' : '記録しました');
  await loadPinDetail();
}

/**
 * Delete an entry of the history after the user confirms
 */
async function handleDeleteEntry(entry: HistoryEntry, button: HTMLButtonElement): Promise<void> {
  if (!pinId || !confirm('この記録を削除してもよろしいですか？')) return;

  button.disabled = true;
  try {
    await api.deleteHistoryEntry(pinId, entry.id);
  } catch (error) {
    console.error('Error deleting entry:', error);
    toast.error('記録の削除に失敗しました');
    button.disabled = false;
    return;
  }
  toast.success('記録を削除しました');
  await loadPinDetail();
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
  ({ user } = await initPage(useCase => useCase.titles.detail));
  getElementById('backLink').textContent = `← ${getUseCase().words.item}一覧に戻る`;

  loadPinDetail();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
