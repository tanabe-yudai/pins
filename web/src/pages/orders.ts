/**
 * List page (orders.html)
 */
import { initMap, createPinMarker, createPinPopup } from '../lib/map';
import type { MapMarker, MapView } from '../lib/plugin';
import { toast } from '../lib/toast';
import { getElementById, showEmptyState } from '../lib/utils';
import { confirmAndDeletePin, loadListedPins } from '../lib/pins';
import { AUTO_REFRESH_INTERVAL } from '../lib/config';
import { html } from '../lib/html';
import { setSanitizedContent } from '../lib/sanitize';
import { icon } from '../lib/icons';
import { initPage } from '../lib/page';
import { getUseCase, statusBadge } from '../lib/useCase';
import type { ListedPin } from '../types';

// State
let map: MapView;
let allPins: ListedPin[] = [];
let currentFilter: string = 'all';
let markers: MapMarker[] = [];

/**
 * Load pins from API
 */
async function loadPins(): Promise<void> {
  try {
    allPins = await loadListedPins();
    displayPins();
    displayMap();
  } catch (error) {
    console.error('Error loading pins:', error);
    toast.error(`${getUseCase().words.item}の読み込みに失敗しました`);
  }
}

/**
 * Pins that match the current filter, in display order
 */
function getFilteredPins(): ListedPin[] {
  return allPins
    .filter(pin => currentFilter === 'all' || pin.status === currentFilter)
    .sort(getUseCase().compare);
}

/**
 * Display the list
 */
function displayPins(): void {
  const filteredPins = getFilteredPins();
  const ordersList = getElementById('ordersList');
  const useCase = getUseCase();

  if (filteredPins.length === 0) {
    showEmptyState(ordersList, `${useCase.words.item}がありません`);
    return;
  }

  const cards = filteredPins.map(
    pin => html`
      <div class="order-card" data-order-id="${pin.id}">
        <div class="order-header">
          <span class="order-id">#${pin.id}</span>
          ${statusBadge(pin.status)}
          <button class="btn-icon btn-delete" data-delete="${pin.id}" title="削除" aria-label="削除">${icon('trash')}</button>
        </div>
        ${pin.customer_name ? html`<div class="order-name">${pin.customer_name}</div>` : ''}
        <div class="order-address">${pin.address}</div>
        <div class="order-meta">${useCase.summaryHtml(pin)}</div>
        ${pin.note ? html`<div class="order-note">${icon('note')}<span>${pin.note}</span></div>` : ''}
      </div>
    `
  );

  setSanitizedContent(ordersList, html`${cards}`);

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
      if (orderId && (await confirmAndDeletePin(orderId))) {
        await loadPins();
      }
    });
  });
}

/**
 * Display map markers
 */
function displayMap(): void {
  // Clear existing markers
  markers.forEach(marker => marker.remove());
  markers = [];

  const filteredPins = getFilteredPins();

  // Add markers for each pin
  filteredPins.forEach(pin => {
    const marker = createPinMarker(pin, map);
    const popup = createPinPopup(pin, { onDetailClick: () => goToDetail(String(pin.id)) });
    marker.addPopup(popup, 'on-click');
    markers.push(marker);
  });

  // Show all markers
  if (markers.length > 0) {
    map.showAll(filteredPins.map(pin => ({ lat: pin.lat, lng: pin.lng })));
  }
}

/**
 * Display a filter button for each status
 */
function displayFilters(): void {
  const labels = Object.entries(getUseCase().statuses).map(([status, { label }]) => [
    status,
    label,
  ]);
  const buttons = [['all', '全て'], ...labels].map(([status, label]) => {
    const button = document.createElement('button');
    button.className = 'filter-btn';
    button.dataset.status = status;
    button.textContent = label;
    button.addEventListener('click', () => handleFilterChange(status));
    return button;
  });
  buttons[0].classList.add('active');
  getElementById('filters').replaceChildren(...buttons);
}

/**
 * Handle filter change
 */
function handleFilterChange(status: string): void {
  currentFilter = status;
  displayPins();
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
  await initPage(useCase => useCase.titles.list);
  getElementById('heading').textContent = `${getUseCase().words.item}一覧`;
  displayFilters();

  try {
    // Initialize map
    map = await initMap('map');

    // Initial load
    loadPins();

    // Auto-refresh
    setInterval(loadPins, AUTO_REFRESH_INTERVAL);
  } catch (error) {
    console.error('Error initializing page:', error);
    toast.error('ページの初期化に失敗しました');
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
