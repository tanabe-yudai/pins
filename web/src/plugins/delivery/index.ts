/**
 * Deliveries: the use case that stores have by default. Its styles are in style.css.
 */
import { APP_LABELS } from '../../lib/config';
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
  pending: { label: '待機中', color: '#f39c12' },
  delivering: { label: '配達中', color: '#3498db' },
  delivered: { label: '配達済', color: '#2ecc71' },
  completed: { label: '下げ膳済', color: '#95a5a6' },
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
  links: [{ href: 'delivery.html', label: '配達更新' }],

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
    <span>💰 ${formatCurrency(amount)}</span>
    <span>🕐 ${formatDate(eta)}</span>`,

  popupHtml({ amount }) {
    const text = formatCurrency(amount);
    if (text === '-') return '';
    return `<div style="margin-bottom: 8px; font-size: 15px;"><strong style="color: #000000 !important;">金額:</strong> <span style="color: #006600 !important; font-weight: 800;">${text}</span></div>`;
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
      ${note ? `<div style="margin-top: 0.5rem;">${note}</div>` : ''}
      ${
        received
          ? `
      <div style="margin-top: 0.5rem; padding: 0.5rem; background: #f0f8ff; border-radius: 4px;">
        <div style="font-size: 0.9rem; color: #555;">💴 受取金額: ¥${received.toLocaleString()}</div>
        ${
          change !== null
            ? `<div style="font-size: 0.9rem; font-weight: 600; color: ${change >= 0 ? '#27ae60' : '#e74c3c'};">お釣り: ¥${change.toLocaleString()}</div>`
            : ''
        }
      </div>`
          : ''
      }`;
  },
};

export const delivery: WebPlugin = { useCases: [useCase] };
