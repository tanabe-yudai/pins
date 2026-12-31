/**
 * Visits: records of calls on people, for example to say hello.
 *
 * Each visit is an entry in the history of its pin with the status "visited". The number of
 * visits and the last date are derived from these entries.
 */
import type { UseCase, WebPlugin } from '../../lib/plugin';
import { getElementById } from '../../lib/utils';
import type { HistoryEntry, ListedPin } from '../../types';
import './visits.css';

type VisitContents = {
  /** YYYY-MM-DD */
  visited_on: string;
  staff: string | null;
  note: string | null;
};

type Visit = HistoryEntry<VisitContents>;
type VisitPin = ListedPin<object, VisitContents>;

const isVisit = (entry: Visit): boolean => entry.status === 'visited';

/** Date of the last visit, or an empty string, which sorts first */
const lastVisit = ({ history = [] }: VisitPin): string =>
  history
    .filter(isVisit)
    .map(visit => visit.visited_on)
    .sort()
    .at(-1) ?? '';

const countVisits = ({ history = [] }: VisitPin): number => history.filter(isVisit).length;

const formatDay = (day: string): string =>
  day ? new Date(`${day}T00:00`).toLocaleDateString('ja-JP') : '-';

/** Today in the time zone of the device */
function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const useCase: UseCase<object, VisitContents> = {
  id: 'visits',
  name: '訪問記録',
  statuses: {
    planned: { label: '未訪問', color: '#f39c12' },
    visited: { label: '訪問済', color: '#2ecc71' },
  },
  words: { item: '訪問先', place: '訪問先', person: 'お名前', history: '訪問の記録' },
  titles: { register: '訪問先登録', list: '訪問先一覧', detail: '訪問先詳細' },
  listsHistory: true,

  entryForm: {
    title: '訪問を記録',
    html: `
      <div class="form-group">
        <label for="visitedOn">訪問日</label>
        <input type="date" id="visitedOn" required>
      </div>
      <div class="form-group">
        <label for="staff">担当者</label>
        <input type="text" id="staff" maxlength="100">
      </div>
      <div class="form-group">
        <label for="visitNote">メモ</label>
        <textarea id="visitNote" maxlength="1000" rows="3"></textarea>
      </div>`,
    reset({ name, email }) {
      getElementById<HTMLInputElement>('visitedOn').value = today();
      getElementById<HTMLInputElement>('staff').value = name || email;
      getElementById<HTMLTextAreaElement>('visitNote').value = '';
    },
    fill({ visited_on, staff, note }) {
      getElementById<HTMLInputElement>('visitedOn').value = visited_on;
      getElementById<HTMLInputElement>('staff').value = staff ?? '';
      getElementById<HTMLTextAreaElement>('visitNote').value = note ?? '';
    },
    read: () => ({
      status: 'visited',
      contents: {
        visited_on: getElementById<HTMLInputElement>('visitedOn').value,
        staff: getElementById<HTMLInputElement>('staff').value.trim() || null,
        note: getElementById<HTMLTextAreaElement>('visitNote').value.trim() || null,
      },
    }),
  },

  /** Longest without a visit first */
  compare: (a, b) => lastVisit(a).localeCompare(lastVisit(b)),

  summaryHtml: pin => `
    <span>👋 訪問 ${countVisits(pin)}回</span>
    <span>📅 最終 ${formatDay(lastVisit(pin))}</span>`,

  popupHtml: pin => `
    <div style="margin-bottom: 8px; font-size: 15px;"><strong style="color: #000000 !important;">訪問回数:</strong> <span style="color: #006600 !important; font-weight: 800;">${countVisits(pin)}回</span></div>
    <div style="margin-bottom: 8px; font-size: 15px;"><strong style="color: #000000 !important;">最終訪問日:</strong> <span style="color: #000000 !important;">${formatDay(lastVisit(pin))}</span></div>`,

  detailHtml: pin => `
    <div class="detail-row">
      <div class="detail-label">訪問回数</div>
      <div class="detail-value">${countVisits(pin)}回</div>
    </div>
    <div class="detail-row">
      <div class="detail-label">最終訪問日</div>
      <div class="detail-value">${formatDay(lastVisit(pin))}</div>
    </div>`,

  /** By the date of the visit, which may have been entered later */
  arrangeHistory: history =>
    history.filter(isVisit).sort((a, b) => b.visited_on.localeCompare(a.visited_on)),

  historyHtml: ({ visited_on, staff, note }) => `
    <div style="margin-top: 0.5rem; font-weight: 600;">訪問日: ${formatDay(visited_on)}</div>
    ${staff ? `<div>担当者: ${staff}</div>` : ''}
    ${note ? `<div style="margin-top: 0.5rem; white-space: pre-wrap;">${note}</div>` : ''}`,
};

export const visits: WebPlugin = { useCases: [useCase] };
