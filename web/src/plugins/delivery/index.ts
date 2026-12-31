/**
 * Deliveries: the use case that stores have by default. Its styles are in style.css.
 */
import { APP_LABELS } from '../../lib/config';
import { icon } from '../../lib/icons';
import type { UseCase, WebPlugin } from '../../lib/plugin';
import { formatCurrency, formatDate, getElementById } from '../../lib/utils';
import type { Pin } from '../../types';

export type DeliveryContents = {
  amount: number | null;
  eta: string | null;
  duration: number | null;
};

export type DeliveryHistory = {
  note: string | null;
  received_amount: number | null;
};

export type Order = Pin<DeliveryContents>;

export const USE_CASE_ID = 'delivery';

export const STATUSES = {
  pending: { label: '待機中', color: '#f59e0b' },
  delivering: { label: '配達中', color: '#2563eb' },
  delivered: { label: '配達済', color: '#16a34a' },
  completed: { label: '下げ膳済', color: '#8a8a86' },
};

export type OrderStatus = keyof typeof STATUSES;

/** Also the priority in lists */
const STATUS_ORDER = Object.keys(STATUSES);

/**
 * Sort by status, then by ETA (earlier first, orders without ETA last)
 */
export function compareOrders(a: Order, b: Order): number {
  const statusDiff = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
  if (statusDiff !== 0) return statusDiff;

  if (!a.eta && !b.eta) return 0;
  if (!a.eta) return 1;
  if (!b.eta) return -1;
  return new Date(a.eta).getTime() - new Date(b.eta).getTime();
}

/**
 * Set default ETA to 30 minutes from now
 */
function setDefaultETA(): void {
  const now = new Date();
  now.setMinutes(now.getMinutes() + 30);
  // Use local timezone components (toISOString() returns UTC which causes offset in JST)
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  getElementById<HTMLInputElement>('eta').value = `${year}-${month}-${day}T${hours}:${minutes}`;
}

const useCase: UseCase<DeliveryContents, DeliveryHistory> = {
  id: USE_CASE_ID,
  name: '配達',
  statuses: STATUSES,
  words: { item: '案件', place: '配達先', person: 'お客様名', history: 'ステータス履歴' },
  titles: {
    register: APP_LABELS.pageMapRegister,
    list: APP_LABELS.pageOrderList,
    detail: APP_LABELS.pageOrderDetail,
  },
  links: [{ href: 'delivery.html', label: '配達更新', icon: 'truck' }],

  form: {
    html: `
      <div class="form-group">
        <label for="amount">金額 (円)</label>
        <input type="number" id="amount" min="0" placeholder="1500">
      </div>
      <div class="form-group">
        <label for="eta">配達予定時刻</label>
        <input type="datetime-local" id="eta">
      </div>`,
    reset: setDefaultETA,
    read() {
      const amount = getElementById<HTMLInputElement>('amount').value.trim();
      return {
        amount: amount !== '' ? parseInt(amount) : null,
        eta: getElementById<HTMLInputElement>('eta').value || null,
        duration: null,
      };
    },
  },

  compare: compareOrders,

  summaryHtml: ({ amount, eta }) => `
    <span>${icon('banknote')}${formatCurrency(amount)}</span>
    <span>${icon('clock')}${formatDate(eta)}</span>`,

  popupHtml({ amount }) {
    const text = formatCurrency(amount);
    if (text === '-') return '';
    return `<div class="order-meta"><span>${icon('banknote')}${text}</span></div>`;
  },

  detailHtml: ({ amount, eta }) => `
    <div class="detail-row">
      <div class="detail-label">金額</div>
      <div class="detail-value">${formatCurrency(amount)}</div>
    </div>
    <div class="detail-row">
      <div class="detail-label">配達予定時刻</div>
      <div class="detail-value">${formatDate(eta)}</div>
    </div>`,

  historyHtml({ note, received_amount: received }, { amount }) {
    const change = received && amount ? received - amount : null;
    return `
      ${note ? `<p class="history-note">${note}</p>` : ''}
      ${
        received
          ? `
      <div class="order-meta">
        <span>${icon('banknote')}受取金額 ${formatCurrency(received)}</span>
        ${change !== null ? `<span class="${change >= 0 ? 'change-ok' : 'change-short'}">お釣り ${formatCurrency(change)}</span>` : ''}
      </div>`
          : ''
      }`;
  },
};

export const delivery: WebPlugin = { useCases: [useCase] };
