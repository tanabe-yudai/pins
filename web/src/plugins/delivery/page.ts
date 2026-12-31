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
import { initPage } from '../../lib/page';
import { getUseCase } from '../../lib/useCase';
import {
  compareOrders,
  STATUSES,
  USE_CASE_ID,
  type DeliveryContents,
  type DeliveryHistory,
  type Order,
  type OrderStatus,
} from '.';

/** Button that moves an order to its next status */
const NEXT_ACTIONS: Partial<Record<string, { status: OrderStatus; label: string }>> = {
  pending: { status: 'delivering', label: '🚚 配達開始' },
  delivering: { status: 'delivered', label: '✅ 出前済' },
  delivered: { status: 'completed', label: '🍽️ 下げ膳済' },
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
        <div class="order-header">
          <span class="order-id">#${order.id}</span>
          <span class="status-badge ${order.status}">${STATUSES[order.status as OrderStatus].label}</span>
        </div>
        ${order.customer_name ? `<div class="delivery-customer-name">${order.customer_name}</div>` : ''}
        <div class="order-address" style="margin: 0.5rem 0; font-size: 1.1rem;">
          📍 ${order.address}
        </div>
        <div class="order-meta" style="margin-bottom: 0.5rem;">
          <span>💰 ${formatCurrency(order.amount)}</span>
          <span>🕐 ${formatDate(order.eta)}</span>
        </div>
        ${order.note ? `<div class="delivery-note">📝 ${order.note}</div>` : ''}

        ${
          order.status === 'delivering' && order.amount
            ? `
        <div class="change-calculator">
          <div class="change-calculator-title">💴 お釣り計算</div>
          <div class="change-calculator-input">
            <label style="min-width: 80px;">受取金額:</label>
            <input
              type="number"
              class="received-amount-input"
              data-order-id="${order.id}"
              data-amount="${order.amount}"
              placeholder="受け取った金額"
            />
            <span style="min-width: 30px; text-align: right;">円</span>
          </div>
          <div class="change-display" data-order-id="${order.id}"></div>
        </div>
        `
            : ''
        }

        <div class="delivery-actions">
          ${nextAction ? `<button class="btn-${nextAction.status}" data-action="${nextAction.status}">${nextAction.label}</button>` : ''}
          <button class="btn-nav" data-action="navigate" data-address="${order.address}">
            🗺️ ナビ起動
          </button>
        </div>
      </div>
    `;
    })
    .join('');

  setSanitizedContent(deliveryList, html);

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
      changeDisplay.textContent = `お釣り: ¥${change.toLocaleString()}`;
      changeDisplay.style.color = '#27ae60';
    } else {
      changeDisplay.textContent = `不足: ¥${Math.abs(change).toLocaleString()}`;
      changeDisplay.style.color = '#e74c3c';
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
