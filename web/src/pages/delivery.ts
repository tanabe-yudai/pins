/**
 * Delivery page (delivery.html)
 * Requires authentication (driver role or higher)
 */
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, openNavigation, formatCurrency, formatDate } from '../lib/utils';
import { STATUS_LABELS, AUTO_REFRESH_INTERVAL } from '../lib/config';
import { setSanitizedContent } from '../lib/sanitize';
import { initTheme, toggleTheme } from '../lib/theme';
import { initSiteTitle, APP_LABELS } from '../lib/config';
import { initIcons } from '../lib/icons';
import { requireAuth } from '../lib/authGuard';
import { auth } from '../lib/auth';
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
 * Status priority for sorting (lower number = higher priority)
 */
const STATUS_PRIORITY: Record<OrderStatus, number> = {
  pending: 1,
  delivering: 2,
  delivered: 3,
  completed: 4,
};

/**
 * Display orders list
 */
function displayOrders(): void {
  const activeOrders = orders
    .filter(
      order =>
        order.status === 'pending' || order.status === 'delivering' || order.status === 'delivered'
    )
    .sort((a, b) => {
      // First, sort by status priority
      const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
      if (statusDiff !== 0) return statusDiff;

      // If same status, sort by ETA (earlier first)
      if (!a.eta && !b.eta) return 0;
      if (!a.eta) return 1;
      if (!b.eta) return -1;
      return new Date(a.eta).getTime() - new Date(b.eta).getTime();
    });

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
      order => `
      <div class="delivery-card" data-order-id="${order.id}">
        <div class="order-header">
          <span class="order-id">#${order.id}</span>
          <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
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
  if (!confirm(`ステータスを「${STATUS_LABELS[newStatus]}」に変更しますか？`)) {
    return;
  }

  try {
    // Get received amount from input if it exists
    const receivedAmountInput = document.querySelector<HTMLInputElement>(
      `.received-amount-input[data-order-id="${orderId}"]`
    );
    const receivedAmount = receivedAmountInput ? parseInt(receivedAmountInput.value) || null : null;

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
async function init(): Promise<void> {
  await requireAuth();

  // Initialize theme
  initTheme();
  initSiteTitle(APP_LABELS.pageDeliveryUpdate);

  // Theme toggle button
  const themeToggle = getElementById('themeToggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', toggleTheme);
  }

  // Display current user
  const user = auth.getUser();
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

  // Initial load
  loadOrders();

  // Auto-refresh
  setInterval(loadOrders, AUTO_REFRESH_INTERVAL);

  // Initialize Lucide icons
  initIcons();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
