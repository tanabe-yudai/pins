/**
 * What the pins of the current store are for
 */
import { plugins, type UseCase } from './plugin';

let current: UseCase | null = null;

/** The use case of the store. Only known after initPage() */
export function getUseCase(): UseCase {
  if (!current) throw new Error('The use case is not loaded');
  return current;
}

/** All use cases that a store can have */
export const listUseCases = (): UseCase[] => plugins.flatMap(plugin => plugin.useCases ?? []);

export function setUseCase(id: string): void {
  const useCase = listUseCases().find(({ id: other }) => other === id);
  if (!useCase) throw new Error(`この店舗の用途（${id}）を表示するプラグインがありません`);
  current = useCase;
}

/** Badge with the label and the color of a status, as HTML */
export function statusBadge(status: string): string {
  const { label, color } = getUseCase().statuses[status] ?? { label: status, color: 'gray' };
  return `<span class="status-badge" style="--status-color: ${color}">${label}</span>`;
}

/** Options for a <select> of the use cases */
export const createUseCaseOptions = (): HTMLOptionElement[] =>
  listUseCases().map(
    ({ id, name }) => new Option(name, id, id === current?.id, id === current?.id)
  );
