/**
 * Delivery page (delivery.html)
 * Requires authentication
 */
import * as api from '../../lib/api';
import { openNavigation } from '../../lib/map';
import { toast } from '../../lib/toast';
import { getElementById, formatCurrency, formatDate, showEmptyState } from '../../lib/utils';
import { APP_LABELS, AUTO_REFRESH_INTERVAL } from '../../lib/config';
import { setSanitizedContent } from '../../lib/sanitize';
import { icon, type IconName } from '../../lib/icons';
import { initPage } from '../../lib/page';
import { getUseCase, statusBadge } from '../../lib/useCase';
import {
  STATUSES,
  USE_CASE_ID,
  type DeliveryContents,
  type DeliveryHistory,
  type Order,
  type OrderStatus,
} from '.';
import { compareOrders } from './sort';

/** Button that moves an order to its next status */
const NEXT_ACTIONS: Partial<
  Record<string, { status: OrderStatus; label: string; icon: IconName }>
> = {
  pending: { status: 'delivering', label: '配達開始', icon: 'truck' },
  delivering: { status: 'delivered', label: '出前済', icon: 'check' },
  delivered: { status: 'completed', label: '下げ膳済', icon: 'dishes' },
};

// State
let orders: Order[] = [];

/**
 * Load orders from API
 */
async function loadOrders(): Promise<void> {
  try {
    orders = await api.getPins<DeliveryContents>();
    displayOrders();
  } catch (error) {
    console.error('Error loading orders:', error);
    toast.error('案件の読み込みに失敗しました');
  }
}

/**
 * Display orders list
 */
function displayOrders(): void {
  const activeOrders = orders.filter(order => order.status !== 'completed').sort(compareOrders);
  const deliveryList = getElementById('deliveryList');

  if (activeOrders.length === 0) {
    showEmptyState(deliveryList, '配達案件がありません');
    return;
  }

  const html = activeOrders
    .map(order => {
      const nextAction = NEXT_ACTIONS[order.status];
      return `
      <div class="delivery-card" data-order-id="${order.id}">
        <div class="delivery-place">
          <div class="order-header">
            <span class="order-id">#${order.id}</span>
            ${statusBadge(order.status)}
          </div>
          ${order.customer_name ? `<div class="order-name">${order.customer_name}</div>` : ''}
          <div class="order-address">${order.address}</div>
          ${order.note ? `<div class="order-note">${icon('note')}<span>${order.note}</span></div>` : ''}
        </div>
        <div class="order-meta">
          <span>${icon('clock')}${formatDate(order.eta)}</span>
          <span>${icon('banknote')}${formatCurrency(order.amount)}</span>
        </div>

        ${
          order.status === 'delivering' && order.amount
            ? `
        <div class="change-calculator">
          <label for="received-${order.id}">受取金額</label>
          <div class="change-calculator-input">
            <input
              type="number"
              inputmode="numeric"
              id="received-${order.id}"
              class="received-amount-input"
              data-order-id="${order.id}"
              data-amount="${order.amount}"
              placeholder="受け取った金額"
            />
            <span>円</span>
          </div>
          <div class="change-display" data-order-id="${order.id}"></div>
        </div>
        `
            : ''
        }

        <div class="delivery-actions">
          ${nextAction ? `<button class="btn-primary" data-action="${nextAction.status}">${icon(nextAction.icon)}${nextAction.label}</button>` : ''}
          <button class="btn-secondary" data-action="navigate" data-address="${order.address}">${icon('navigation')}ナビ起動</button>
        </div>
      </div>
    `;
    })
    .join('');

  // The list is rebuilt on every refresh, so keep what is being typed
  const typed = new Map<string, string>();
  document.querySelectorAll<HTMLInputElement>('.received-amount-input').forEach(input => {
    if (input.value) typed.set(input.id, input.value);
  });
  const active = document.activeElement;
  const focusedId = active?.matches('.received-amount-input') ? active.id : undefined;

  setSanitizedContent(deliveryList, html);

  typed.forEach((value, id) => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (input) input.value = value;
  });
  if (focusedId) document.getElementById(focusedId)?.focus();

  // Add event listeners to delivery action buttons
  document.querySelectorAll('.delivery-card').forEach(card => {
    const orderId = card.getAttribute('data-order-id');
    if (!orderId) return;

    card.querySelectorAll<HTMLButtonElement>('button[data-action]').forEach(button => {
      button.addEventListener('click', () => {
        const action = button.getAttribute('data-action');

        if (action === 'navigate') {
          const address = button.getAttribute('data-address');
          if (address) {
            openNavigation(address);
          }
        } else if (action) {
          updateStatus(orderId, action as OrderStatus);
        }
      });
    });
  });

  // Add event listeners to received amount inputs for real-time change calculation
  document.querySelectorAll<HTMLInputElement>('.received-amount-input').forEach(input => {
    input.addEventListener('input', handleReceivedAmountInput);
    if (input.value) input.dispatchEvent(new Event('input'));
  });
}

/**
 * Handle received amount input and calculate change
 */
function handleReceivedAmountInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  const orderId = input.getAttribute('data-order-id');
  const amount = parseInt(input.getAttribute('data-amount') || '0');
  const receivedAmount = parseInt(input.value) || 0;

  if (!orderId) return;

  const changeDisplay = document.querySelector<HTMLDivElement>(
    `.change-display[data-order-id="${orderId}"]`
  );

  if (!changeDisplay) return;

  if (receivedAmount > 0) {
    const change = receivedAmount - amount;
    if (change >= 0) {
      changeDisplay.textContent = `お釣り ¥${change.toLocaleString()}`;
      changeDisplay.className = 'change-display change-ok';
    } else {
      changeDisplay.textContent = `不足 ¥${Math.abs(change).toLocaleString()}`;
      changeDisplay.className = 'change-display change-short';
    }
  } else {
    changeDisplay.textContent = '';
  }
}

/**
 * Update order status
 */
async function updateStatus(orderId: string, newStatus: OrderStatus): Promise<void> {
  if (!confirm(`ステータスを「${STATUSES[newStatus].label}」に変更しますか？`)) {
    return;
  }

  try {
    // Get received amount from input if it exists
    const receivedAmountInput = document.querySelector<HTMLInputElement>(
      `.received-amount-input[data-order-id="${orderId}"]`
    );
    const receivedAmount = receivedAmountInput ? parseInt(receivedAmountInput.value) || null : null;

    const contents: DeliveryHistory = { note: null, received_amount: receivedAmount };
    await api.updateStatus(orderId, newStatus, receivedAmount === null ? null : contents);
    toast.success('ステータスを更新しました');
    loadOrders();
  } catch (error) {
    console.error('Error updating status:', error);
    toast.error('ステータスの更新に失敗しました');
  }
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  await initPage(APP_LABELS.pageDeliveryUpdate);
  if (getUseCase().id !== USE_CASE_ID) {
    window.location.href = 'orders.html';
    return;
  }

  // Initial load
  loadOrders();

  // Auto-refresh
  setInterval(loadOrders, AUTO_REFRESH_INTERVAL);
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
