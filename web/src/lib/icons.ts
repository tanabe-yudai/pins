/**
 * Icon Utilities
 * SVG icon generation using Lucide Icons (npm package)
 */
import { createIcons, icons } from 'lucide';

/**
 * Icon name mapping
 * Maps semantic names to Lucide icon names
 */
export const IconMap = {
  // Navigation
  map: 'map',
  pin: 'map-pin',
  navigation: 'navigation',

  // Actions
  plus: 'plus',
  edit: 'pencil',
  delete: 'trash-2',
  save: 'save',
  cancel: 'x',
  check: 'check',

  // Status
  pending: 'clock',
  delivering: 'truck',
  delivered: 'package-check',
  completed: 'check-circle',

  // Info
  info: 'info',
  warning: 'alert-triangle',
  error: 'alert-circle',
  success: 'check-circle-2',

  // UI
  close: 'x',
  menu: 'menu',
  search: 'search',
  filter: 'filter',
  refresh: 'refresh-cw',
  settings: 'settings',

  // Data
  calendar: 'calendar',
  time: 'clock',
  currency: 'dollar-sign',
  user: 'user',
  location: 'map-pin',

  // Theme
  sun: 'sun',
  moon: 'moon',
} as const;

export type IconName = keyof typeof IconMap;

/**
 * Create an SVG icon element using Lucide
 * @param name - Icon name from IconMap or direct Lucide icon name
 * @param className - Optional CSS class names
 * @returns SVG element
 */
export function createIcon(name: IconName | string, className: string = ''): SVGElement {
  const iconName = (IconMap[name as IconName] || name) as string;

  // Create container for Lucide to render into
  const container = document.createElement('i');
  container.setAttribute('data-lucide', iconName);

  if (className) {
    container.className = className;
  } else {
    container.className = 'icon';
  }

  // Lucide will replace this element with the actual SVG when initIcons() is called
  return container as unknown as SVGElement;
}

/**
 * Initialize Lucide icons in a container
 * Call this after adding icons to the DOM
 * @param _container - Container element (defaults to document.body)
 */
export function initIcons(_container: HTMLElement = document.body): void {
  createIcons({
    icons,
    nameAttr: 'data-lucide',
  });
}

/**
 * Create an icon with text
 * @param iconName - Icon name
 * @param text - Text to display
 * @param className - Optional CSS class names
 * @returns Container element with icon and text
 */
export function createIconText(
  iconName: IconName | string,
  text: string,
  className: string = ''
): HTMLSpanElement {
  const container = document.createElement('span');
  container.className = `icon-text ${className}`;

  const icon = createIcon(iconName, 'icon');
  const textNode = document.createTextNode(text);

  container.appendChild(icon);
  container.appendChild(textNode);

  return container;
}
