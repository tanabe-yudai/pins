/**
 * Delivery page (delivery.html)
 */
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, openNavigation, formatCurrency, formatDate } from '../lib/utils';
import { STATUS_LABELS, AUTO_REFRESH_INTERVAL } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle } from '../lib/config';
import { initIcons } from '../lib/icons';
import type { Order, OrderStatus } from '../types';

// State
let orders: Order[] = [];

/**
 * Load orders from API
 */
async function loadOrders(): Promise<void> {
  try {
    orders = await api.getOrders();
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
  const activeOrders = orders.filter(
    (order) =>
      order.status === 'pending' || order.status === 'delivering' || order.status === 'delivered'
  );

  const deliveryList = getElementById('deliveryList');

  if (activeOrders.length === 0) {
    deliveryList.textContent = '';
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'empty-state';
    emptyDiv.textContent = '配達案件がありません';
    deliveryList.appendChild(emptyDiv);
    return;
  }

  const html = activeOrders
    .map(
      (order) => `
      <div class="delivery-card" data-order-id="${order.id}">
        <div class="order-header">
          <span class="order-id">#${order.id}</span>
          <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
        </div>
        ${order.customer_name ? `<div style="font-weight: 700; font-size: 1.3rem; margin: 0.5rem 0; color: #2c3e50;">${order.customer_name}</div>` : ''}
        <div class="order-address" style="margin: 0.5rem 0; font-size: 1.1rem;">
          📍 ${order.address}
        </div>
        <div class="order-meta" style="margin-bottom: 0.5rem;">
          <span>💰 ${formatCurrency(order.amount)}</span>
          <span>🕐 ${formatDate(order.eta)}</span>
        </div>
        ${order.note ? `<div style="padding: 0.5rem; background: #f8f9fa; border-radius: 4px; margin-bottom: 0.5rem;">📝 ${order.note}</div>` : ''}

        ${
          (order.status === 'delivering' || order.status === 'delivered') && order.amount
            ? `
        <div style="margin: 1rem 0; padding: 1rem; background: #f0f8ff; border-radius: 8px; border: 2px solid #3498db;">
          <div style="font-weight: 600; margin-bottom: 0.5rem; color: #2c3e50;">💴 お釣り計算</div>
          <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.5rem;">
            <label style="min-width: 80px;">受取金額:</label>
            <input
              type="number"
              class="received-amount-input"
              data-order-id="${order.id}"
              data-amount="${order.amount}"
              placeholder="受け取った金額"
              style="flex: 1; padding: 0.5rem; border: 1px solid #ccc; border-radius: 4px; font-size: 1rem;"
            />
            <span style="min-width: 30px; text-align: right;">円</span>
          </div>
          <div class="change-display" data-order-id="${order.id}" style="font-size: 1.5rem; font-weight: 700; color: #27ae60; text-align: center; min-height: 2rem;"></div>
        </div>
        `
            : ''
        }

        <div class="delivery-actions">
          ${
            order.status === 'pending'
              ? `
            <button class="btn-delivering" data-action="delivering">
              🚚 配達開始
            </button>
          `
              : ''
          }
          ${
            order.status === 'delivering'
              ? `
            <button class="btn-delivered" data-action="delivered">
              ✅ 出前済
            </button>
          `
              : ''
          }
          ${
            order.status === 'delivered'
              ? `
            <button class="btn-completed" data-action="completed">
              🍽️ 下げ膳済
            </button>
          `
              : ''
          }
          <button class="btn-nav" data-action="navigate" data-address="${order.address}">
            🗺️ ナビ起動
          </button>
        </div>
      </div>
    `
    )
    .join('');

  setSanitizedContent(deliveryList, html);

  // Add event listeners to delivery action buttons
  document.querySelectorAll('.delivery-card').forEach((card) => {
    const orderId = card.getAttribute('data-order-id');
    if (!orderId) return;

    card.querySelectorAll<HTMLButtonElement>('button[data-action]').forEach((button) => {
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
  document.querySelectorAll<HTMLInputElement>('.received-amount-input').forEach((input) => {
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
  if (!confirm(`ステータスを「${STATUS_LABELS[newStatus]}」に変更しますか？`)) {
    return;
  }

  try {
    // Get received amount from input if it exists
    const receivedAmountInput = document.querySelector<HTMLInputElement>(
      `.received-amount-input[data-order-id="${orderId}"]`
    );
    const receivedAmount = receivedAmountInput
      ? parseInt(receivedAmountInput.value) || null
      : null;

    await api.updateOrderStatus(orderId, newStatus, undefined, receivedAmount);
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
function init(): void {
  // Initialize theme
  initTheme();
  initSiteTitle();

  // Theme toggle button
  const themeToggle = getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  // Initial load
  loadOrders();

  // Auto-refresh
  setInterval(loadOrders, AUTO_REFRESH_INTERVAL);

  // Initialize Lucide icons
  initIcons();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
