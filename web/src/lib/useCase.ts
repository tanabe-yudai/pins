/**
 * What the pins of the current store are for
 */
import { html, isSafeHtml, legacyPluginHtml, type SafeHtml } from './html';
import { plugins, type SafeUseCase, type UseCase } from './plugin';

let current: SafeUseCase | null = null;

/** The use case of the store. Only known after initPage() */
export function getUseCase(): SafeUseCase {
  if (!current) throw new Error('The use case is not loaded');
  return current;
}

/** All use cases that a store can have, as the plugins give them */
export const listUseCases = (): UseCase[] => plugins.flatMap(plugin => plugin.useCases ?? []);

/**
 * The use case with its HTML from html`` templates. One from before 1.1.0 returns strings,
 * which are taken as HTML, as they were then; the app still sanitizes them. The rest comes
 * from the use case itself, which may be an instance of a class
 */
function adopt(useCase: UseCase): SafeUseCase {
  let warned = false;
  const toHtml = (value: SafeHtml | string): SafeHtml => {
    if (isSafeHtml(value)) return value;
    if (!warned) {
      console.warn(`The use case "${useCase.id}" returns HTML as strings; use html\`\` instead`);
      warned = true;
    }
    return legacyPluginHtml(String(value ?? ''));
  };
  const withHtml = <T extends { html: SafeHtml | string }>(form: T | undefined) =>
    form && Object.assign(Object.create(form) as T, { html: toHtml(form.html) });
  return Object.assign(Object.create(useCase) as UseCase, {
    form: withHtml(useCase.form),
    entryForm: withHtml(useCase.entryForm),
    summaryHtml: pin => toHtml(useCase.summaryHtml(pin)),
    popupHtml: pin => toHtml(useCase.popupHtml(pin)),
    detailHtml: pin => toHtml(useCase.detailHtml(pin)),
    historyHtml: (entry, pin) => toHtml(useCase.historyHtml(entry, pin)),
  } satisfies Partial<SafeUseCase>) as SafeUseCase;
}

export function setUseCase(id: string): void {
  const useCase = listUseCases().find(({ id: other }) => other === id);
  if (!useCase) throw new Error(`この店舗の用途（${id}）を表示するプラグインがありません`);
  current = adopt(useCase);
}

/** Badge with the label and the color of a status */
export function statusBadge(status: string): SafeHtml {
  const { statuses } = getUseCase();
  const { label, color } = Object.hasOwn(statuses, status)
    ? statuses[status]
    : { label: status, color: 'gray' };
  return html`<span class="status-badge" style="--status-color: ${color}">${label}</span>`;
}

/** Options for a <select> of the use cases */
export const createUseCaseOptions = (): HTMLOptionElement[] =>
  listUseCases().map(
    ({ id, name }) => new Option(name, id, id === current?.id, id === current?.id)
  );
