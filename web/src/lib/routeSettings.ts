/**
 * What a route page keeps on this device: where its trips end, the pins unchecked, and the plan
 * on screen (so that it survives the page being loaded again, back from the map app).
 * Encrypted with the store key, because the device keeps it after logout. Each store key and
 * each use case has its own, so that they do not mix.
 */
import { decryptJson, encryptJson } from './crypto';
import { getStoreKey } from './storeKey';
import { getUseCase } from './useCase';
import type { KeptRoutePlan, RouteSettings } from '../types';

const storageName = (): string => `pins-route/${getStoreKey().id}/${getUseCase().id}`;

const empty = (): RouteSettings => ({ home: null, excluded: [] });

/** Saves one after another, so that an older one cannot overwrite a newer one */
let saving = Promise.resolve();

export async function loadRouteSettings(): Promise<RouteSettings> {
  const stored = localStorage.getItem(storageName());
  if (!stored) return empty();
  try {
    return { ...empty(), ...(await decryptJson<RouteSettings>(getStoreKey(), 'route', stored)) };
  } catch (error) {
    // Changed or broken: better to start again than to lose the page
    console.warn('Route settings could not be read:', error);
    return empty();
  }
}

export function saveRouteSettings(settings: RouteSettings): Promise<void> {
  // A failed save does not stop the next one
  saving = saving
    .catch(() => {})
    .then(async () => {
      localStorage.setItem(storageName(), await encryptJson(getStoreKey(), 'route', settings));
    });
  return saving;
}

/** Follow what another tab of this device saves, so that saving here does not undo it */
export function watchRouteSettings(onChange: (settings: RouteSettings) => void): void {
  window.addEventListener('storage', event => {
    if (event.key === storageName()) loadRouteSettings().then(onChange);
  });
}

/** The plan is kept apart from the settings: another tab that saves settings does not change it */
const planName = (): string => `${storageName()}/plan`;

/**
 * What the page kept with saveRoutePlan, or null when there is none. One that cannot be read is
 * removed from the device
 */
export async function loadRoutePlan(): Promise<KeptRoutePlan | null> {
  const name = planName();
  const stored = localStorage.getItem(name);
  if (!stored) return null;
  const discard = (): void => {
    if (localStorage.getItem(name) === stored) localStorage.removeItem(name);
  };
  try {
    return { value: await decryptJson<unknown>(getStoreKey(), 'route', stored), discard };
  } catch (error) {
    console.warn('The plan kept could not be read:', error);
    discard();
    return null;
  }
}

/** Keep the plan on screen; the last one saved is kept, whichever tab saved it */
export function saveRoutePlan(plan: unknown): Promise<void> {
  saving = saving
    .catch(() => {})
    .then(async () => {
      localStorage.setItem(planName(), await encryptJson(getStoreKey(), 'route', plan));
    });
  return saving;
}
