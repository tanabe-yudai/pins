/**
 * Deliveries: the use case that stores have by default. Its styles are in style.css.
 */
import { APP_LABELS } from '../../lib/config';
import { html } from '../../lib/html';
import { icon } from '../../lib/icons';
import type { SafeUseCase, WebPlugin } from '../../lib/plugin';
import { formatCurrency, formatDate, getElementById } from '../../lib/utils';
import type { Pin } from '../../types';
import { compareOrders } from './sort';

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

/** 配達予定時刻, which is blank unless a time was agreed with the customer */
const etaText = (eta: string | null): string => (eta ? formatDate(eta) : '時間指定なし');

const useCase: SafeUseCase<DeliveryContents, DeliveryHistory> = {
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
    html: html`
      <div class="form-group">
        <label for="amount">金額 (円)</label>
        <input type="number" id="amount" min="0" placeholder="1500">
      </div>
      <div class="form-group">
        <label for="eta">配達予定時刻</label>
        <input type="datetime-local" id="eta" aria-describedby="etaHint">
        <small id="etaHint">お客様と時刻を約束したときだけ入れます。空欄なら時間指定なしとして、都合のいいところに回ります</small>
      </div>`,
    // The page clears the inputs; 配達予定時刻 stays blank
    reset() {},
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

  summaryHtml: ({ amount, eta }) => html`
    <span>${icon('banknote')}${formatCurrency(amount)}</span>
    <span>${icon('clock')}${etaText(eta)}</span>`,

  popupHtml({ amount }) {
    const text = formatCurrency(amount);
    if (text === '-') return html``;
    return html`<div class="order-meta"><span>${icon('banknote')}${text}</span></div>`;
  },

  detailHtml: ({ amount, eta }) => html`
    <div class="detail-row">
      <div class="detail-label">金額</div>
      <div class="detail-value">${formatCurrency(amount)}</div>
    </div>
    <div class="detail-row">
      <div class="detail-label">配達予定時刻</div>
      <div class="detail-value">${etaText(eta)}</div>
    </div>`,

  historyHtml({ note, received_amount: received }, { amount }) {
    const change = received && amount ? received - amount : null;
    return html`
      ${note ? html`<p class="history-note">${note}</p>` : ''}
      ${
        received
          ? html`
      <div class="order-meta">
        <span>${icon('banknote')}受取金額 ${formatCurrency(received)}</span>
        ${change !== null ? html`<span class="${change >= 0 ? 'change-ok' : 'change-short'}">お釣り ${formatCurrency(change)}</span>` : ''}
      </div>`
          : ''
      }`;
  },
};

export const delivery: WebPlugin = { useCases: [useCase] };
