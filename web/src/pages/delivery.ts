/**
 * Delivery page (delivery.html)
 */
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById, openNavigation, formatCurrency, formatDate, formatDuration } from '../lib/utils';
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
        <div class="order-address" style="margin: 0.5rem 0; font-size: 1.1rem;">
          📍 ${order.address}
        </div>
        <div class="order-meta" style="margin-bottom: 0.5rem;">
          <span>💰 ${formatCurrency(order.amount)}</span>
          <span>🕐 ${formatDate(order.eta)}</span>
          ${order.duration ? `<span>⏱️ ${formatDuration(order.duration)}</span>` : ''}
        </div>
        ${order.note ? `<div style="padding: 0.5rem; background: #f8f9fa; border-radius: 4px; margin-bottom: 0.5rem;">📝 ${order.note}</div>` : ''}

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
}

/**
 * Update order status
 */
async function updateStatus(orderId: string, newStatus: OrderStatus): Promise<void> {
  if (!confirm(`ステータスを「${STATUS_LABELS[newStatus]}」に変更しますか？`)) {
    return;
  }

  try {
    await api.updateOrderStatus(orderId, newStatus);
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
