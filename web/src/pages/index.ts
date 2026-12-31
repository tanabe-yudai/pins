/**
 * Registration page (index.html)
 */
import {
  initMap,
  createPinMarker,
  createPinPopup,
  createTextPopup,
  getMapProvider,
  reverseGeocode,
  getCurrentPosition,
} from '../lib/map';
import type { MapMarker, MapView } from '../lib/plugin';
import * as api from '../lib/api';
import { toast } from '../lib/toast';
import { getElementById } from '../lib/utils';
import { loadListedPins } from '../lib/pins';
import { icon } from '../lib/icons';
import { initPage } from '../lib/page';
import { setSanitizedContent } from '../lib/sanitize';
import { getUseCase } from '../lib/useCase';
import { DEFAULT_MAP_ZOOM } from '../lib/config';
import type { Coordinate, PlaceContents } from '../types';

// State
let map: MapView;
let markers: MapMarker[] = [];
let tempMarker: MapMarker | null = null;
let currentLocationMarker: MapMarker | null = null;
let selectedCoordinates: Coordinate | null = null;
/** Number of the latest click on the map (or of the registration after it): older replies are dropped */
let clickCount = 0;
/** Whether the user has clicked, dragged or zoomed the map */
let mapTouched = false;

/**
 * Load existing pins on map
 */
async function loadPins(): Promise<void> {
  try {
    const pins = await loadListedPins();

    // Clear existing markers
    markers.forEach(marker => marker.remove());
    markers = [];

    // Add markers for each pin
    pins.forEach(pin => {
      const marker = createPinMarker(pin, map, { radius: 8 });
      marker.addPopup(createPinPopup(pin), 'on-click');
      markers.push(marker);
    });
  } catch (error) {
    console.error('Error loading pins:', error);
    toast.error(`${getUseCase().words.item}の読み込みに失敗しました`);
  }
}

/**
 * Handle map click to set address
 */
async function handleMapClick(position: Coordinate): Promise<void> {
  const click = ++clickCount;
  selectedCoordinates = position;

  // The address of the previous point does not belong to this one. Until the new address
  // arrives, the empty field stops a registration with "住所を入力してください"
  const addressInput = getElementById<HTMLInputElement>('address');
  addressInput.value = '';

  // Remove previous temporary marker if exists
  if (tempMarker) {
    tempMarker.remove();
  }

  // Add temporary marker
  const marker = map.addMarker({ position, title: '住所を取得中...' });
  tempMarker = marker;

  // Reverse geocode to get address
  const address = await reverseGeocode(position);

  // Another click or a registration came meanwhile: this address is for another point
  if (click !== clickCount) return;

  // Update marker title
  marker.setTitle(address);

  // Show the address on the map
  marker.addPopup(createTextPopup(address), 'now');

  // Do not overwrite what the user has typed while the address was being fetched
  if (addressInput.value) return;
  addressInput.value = address;

  toast.success('地図から住所を設定しました');
}

/**
 * Get current location and center map
 */
async function handleGetCurrentLocation(): Promise<void> {
  try {
    toast.info('現在地を取得中...');

    const position = await getCurrentPosition();

    // Remove previous current location marker if exists
    if (currentLocationMarker) {
      currentLocationMarker.remove();
    }

    // Center map on current location
    map.moveTo(position, 18);

    // Add marker for current location
    currentLocationMarker = map.addMarker({
      position,
      title: '現在地',
      dot: { color: '#2563eb', radius: 8, opacity: 1 },
    });

    toast.success('現在地を取得しました');
  } catch (error) {
    console.error('Error getting current location:', error);
    if (error instanceof GeolocationPositionError) {
      switch (error.code) {
        case error.PERMISSION_DENIED:
          toast.error('位置情報の使用が許可されていません');
          break;
        case error.POSITION_UNAVAILABLE:
          toast.error('位置情報が利用できません');
          break;
        case error.TIMEOUT:
          toast.error('位置情報の取得がタイムアウトしました');
          break;
        default:
          toast.error('位置情報の取得に失敗しました');
      }
    } else {
      toast.error('位置情報の取得に失敗しました');
    }
  }
}

/**
 * Handle form submission
 */
async function handleFormSubmit(e: Event): Promise<void> {
  e.preventDefault();
  const { form, words } = getUseCase();

  const address = getElementById<HTMLInputElement>('address').value.trim();

  if (!address) {
    toast.warning('住所を入力してください');
    return;
  }

  if (!selectedCoordinates) {
    toast.warning(`地図をクリックして${words.place}の位置を指定してください`);
    return;
  }

  const contents: PlaceContents = {
    customer_name: getElementById<HTMLInputElement>('customerName').value.trim() || null,
    address,
    ...selectedCoordinates,
    ...form?.read(),
    note: getElementById<HTMLTextAreaElement>('note').value || null,
  };

  try {
    await api.createPin(contents);
    toast.success(`${words.item}を登録しました`);
    getElementById<HTMLFormElement>('orderForm').reset();
    form?.reset();

    // Clear selected coordinates, and drop the address that is still being fetched
    selectedCoordinates = null;
    clickCount++;

    // Remove temporary marker
    if (tempMarker) {
      tempMarker.remove();
      tempMarker = null;
    }

    loadPins();
  } catch (error) {
    console.error('Error creating pin:', error);
    toast.error(`${words.item}の登録に失敗しました`);
  }
}

/**
 * Move the map to where the user is, unless the user has already used the map
 */
async function moveToInitialPosition(): Promise<void> {
  try {
    const position = await getCurrentPosition();
    if (!mapTouched) map.moveTo(position, DEFAULT_MAP_ZOOM);
  } catch {
    // Keep the default center if geolocation is denied, unanswered or fails
    console.warn('Using default map center (geolocation unavailable)');
  }
}

/**
 * Initialize page
 */
async function init(): Promise<void> {
  // Until the page is ready, the browser must not submit the form itself and lose the input
  getElementById('orderForm').addEventListener('submit', e => e.preventDefault());
  await initPage(useCase => useCase.titles.register);
  const { words, form } = getUseCase();
  getElementById('heading').textContent = `${words.place}登録`;
  getElementById('personLabel').textContent = words.person;
  setSanitizedContent(getElementById('useCaseFields'), form?.html ?? '');
  form?.reset();

  // Before the map, so that a click on the button works even if the map does not load
  getElementById('orderForm').addEventListener('submit', handleFormSubmit);

  try {
    // Show the map at once. The current position moves it later, as it can take long
    map = await initMap('map');
    ['pointerdown', 'wheel', 'keydown'].forEach(type =>
      getElementById('map').addEventListener(type, () => (mapTouched = true), { capture: true })
    );
    map.onClick(handleMapClick);

    // Add current location button
    const locationButton = document.createElement('button');
    locationButton.innerHTML = `${icon('locate')}現在地`;
    locationButton.className = 'btn-current-location';
    locationButton.addEventListener('click', handleGetCurrentLocation);

    // Add button to map
    map.addButton(locationButton);

    loadPins();
    void moveToInitialPosition();
  } catch (error) {
    console.error('Error initializing map:', error);
    toast.error(`地図の初期化に失敗しました。${getMapProvider().errorHint ?? ''}`);
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
