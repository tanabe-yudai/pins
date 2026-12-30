/**
 * Application configuration
 */
import type { StatusLabels, StatusColors } from '../types';

/** API base URL - uses proxy in dev, relative path in production */
export const API_BASE_URL = '/api';

interface RuntimeConfig {
  googleMapsApiKey?: string;
  pluginScript?: string;
}

let runtimeConfig: Promise<RuntimeConfig> | null = null;

/**
 * Settings that nginx serves in /config.json, so that a prebuilt image can be configured
 */
export function getRuntimeConfig(): Promise<RuntimeConfig> {
  runtimeConfig ??= fetch('/config.json').then(response =>
    // The development server has no /config.json, and answers with a page
    response.headers.get('content-type')?.includes('json') ? response.json() : {}
  );
  return runtimeConfig;
}

/**
 * Google Maps API key: built into the page, or else from the runtime settings
 */
export async function getGoogleMapsApiKey(): Promise<string> {
  const builtIn = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  return builtIn || ((await getRuntimeConfig()).googleMapsApiKey ?? '');
}

/** Default map center (Tokyo) */
export const DEFAULT_MAP_CENTER = { lat: 35.6762, lng: 139.6503 };

/** Default map zoom level (higher = more zoomed in, shows buildings better) */
export const DEFAULT_MAP_ZOOM = 17;

/** Auto refresh interval in milliseconds */
export const AUTO_REFRESH_INTERVAL = 30000;

/** Status labels in Japanese */
export const STATUS_LABELS: StatusLabels = {
  pending: '待機中',
  delivering: '配達中',
  delivered: '配達済',
  completed: '下げ膳済',
};

/** Status colors for UI */
export const STATUS_COLORS: StatusColors = {
  pending: '#f39c12',
  delivering: '#3498db',
  delivered: '#2ecc71',
  completed: '#95a5a6',
};

/** Application text labels (from environment variables with fallbacks) */
export const APP_LABELS = {
  // Site title
  siteTitle: import.meta.env.VITE_SITE_TITLE || 'Pin-Deli',
  siteTitleIcon: import.meta.env.VITE_SITE_TITLE_ICON || '📍',

  // Navigation
  navMapRegister: import.meta.env.VITE_NAV_MAP_REGISTER || '地図・登録',
  navOrderList: import.meta.env.VITE_NAV_ORDER_LIST || '案件一覧',
  navDeliveryUpdate: import.meta.env.VITE_NAV_DELIVERY_UPDATE || '配達更新',

  // Page titles
  pageMapRegister: import.meta.env.VITE_PAGE_MAP_REGISTER || '配達先登録',
  pageOrderList: import.meta.env.VITE_PAGE_ORDER_LIST || '案件一覧',
  pageDeliveryUpdate: import.meta.env.VITE_PAGE_DELIVERY_UPDATE || '配達更新',
  pageOrderDetail: import.meta.env.VITE_PAGE_ORDER_DETAIL || '案件詳細',

  // Filter buttons
  filterAll: import.meta.env.VITE_FILTER_ALL || '全て',
  filterPending: import.meta.env.VITE_FILTER_PENDING || '待機中',
  filterDelivering: import.meta.env.VITE_FILTER_DELIVERING || '配達中',
  filterDelivered: import.meta.env.VITE_FILTER_DELIVERED || '配達済',
  filterCompleted: import.meta.env.VITE_FILTER_COMPLETED || '下げ膳済',

  // Form labels
  formCustomerName: import.meta.env.VITE_FORM_CUSTOMER_NAME || 'お客様名',
  formCustomerNamePlaceholder: import.meta.env.VITE_FORM_CUSTOMER_NAME_PLACEHOLDER || '例: 田中様',
  formAddress: import.meta.env.VITE_FORM_ADDRESS || '住所',
  formAddressPlaceholder:
    import.meta.env.VITE_FORM_ADDRESS_PLACEHOLDER || '例: 東京都渋谷区神南1-1-1',
  formAddressHelper:
    import.meta.env.VITE_FORM_ADDRESS_HELPER || '地図をクリックすると住所に自動入力されます',
  formAmount: import.meta.env.VITE_FORM_AMOUNT || '金額 (円)',
  formAmountPlaceholder: import.meta.env.VITE_FORM_AMOUNT_PLACEHOLDER || '1500',
  formEta: import.meta.env.VITE_FORM_ETA || '配達予定時刻',
  formDuration: import.meta.env.VITE_FORM_DURATION || '所要時間 (分)',
  formDurationPlaceholder: import.meta.env.VITE_FORM_DURATION_PLACEHOLDER || '15',
  formNote: import.meta.env.VITE_FORM_NOTE || '備考',
  formNotePlaceholder: import.meta.env.VITE_FORM_NOTE_PLACEHOLDER || 'マンション1階',
  formSubmit: import.meta.env.VITE_FORM_SUBMIT || '登録',

  // Buttons
  btnCurrentLocation: import.meta.env.VITE_BTN_CURRENT_LOCATION || '📍 現在地',
  btnNavigation: import.meta.env.VITE_BTN_NAVIGATION || '🗺️ ナビゲーションを起動',
  btnBackToList: import.meta.env.VITE_BTN_BACK_TO_LIST || '← 案件一覧に戻る',

  // Detail page labels
  detailOrder: import.meta.env.VITE_DETAIL_ORDER || '案件',
  detailCustomerName: import.meta.env.VITE_DETAIL_CUSTOMER_NAME || 'お客様名',
  detailAddress: import.meta.env.VITE_DETAIL_ADDRESS || '住所',
  detailAmount: import.meta.env.VITE_DETAIL_AMOUNT || '金額',
  detailEta: import.meta.env.VITE_DETAIL_ETA || '配達予定時刻',
  detailDuration: import.meta.env.VITE_DETAIL_DURATION || '所要時間',
  detailNote: import.meta.env.VITE_DETAIL_NOTE || '備考',
  detailCreatedAt: import.meta.env.VITE_DETAIL_CREATED_AT || '作成日時',
  detailUpdatedAt: import.meta.env.VITE_DETAIL_UPDATED_AT || '更新日時',
  detailMap: import.meta.env.VITE_DETAIL_MAP || '地図',
  detailStatusHistory: import.meta.env.VITE_DETAIL_STATUS_HISTORY || 'ステータス履歴',
  detailNoHistory: import.meta.env.VITE_DETAIL_NO_HISTORY || '履歴がありません',

  // Empty states
  emptyOrders: import.meta.env.VITE_EMPTY_ORDERS || '案件がありません',
  emptyFiltered: import.meta.env.VITE_EMPTY_FILTERED || '該当する案件がありません',

  // Theme
  themeToggleLabel: import.meta.env.VITE_THEME_TOGGLE_LABEL || 'テーマ切り替え',
} as const;

/**
 * Initialize site title and browser tab title from environment variables
 */
export function initSiteTitle(pageTitle?: string): void {
  const siteTitleElement = document.getElementById('siteTitle');
  if (siteTitleElement) {
    siteTitleElement.textContent = `${APP_LABELS.siteTitleIcon} ${APP_LABELS.siteTitle}`;
  }

  if (pageTitle) {
    document.title = `${pageTitle} - ${APP_LABELS.siteTitle}`;
  } else {
    document.title = APP_LABELS.siteTitle;
  }
}
