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

export function setUseCase(id: string): void {
  const useCase = plugins
    .flatMap(plugin => plugin.useCases ?? [])
    .find(({ id: other }) => other === id);
  if (!useCase) throw new Error(`この店舗の用途（${id}）を表示するプラグインがありません`);
  current = useCase;
}
