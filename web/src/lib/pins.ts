/**
 * Pin helpers shared by the pages
 */
import * as api from './api';
import { toast } from './toast';
import { getUseCase } from './useCase';
import type { ListedPin } from '../types';

/**
 * Get the pins for a list or map, with their history if the use case shows something of it
 */
export function loadListedPins(): Promise<ListedPin[]> {
  return getUseCase().listsHistory ? api.getPinsWithHistory() : api.getPins();
}

/**
 * Delete a pin after the user confirms
 * @returns true if the pin was deleted
 */
export async function confirmAndDeletePin(id: string): Promise<boolean> {
  const { item } = getUseCase().words;
  if (!confirm(`この${item}を削除してもよろしいですか？`)) {
    return false;
  }

  try {
    await api.deletePin(id);
    toast.success(`${item}を削除しました`);
    return true;
  } catch (error) {
    console.error('Error deleting pin:', error);
    toast.error(`${item}の削除に失敗しました`);
    return false;
  }
}
