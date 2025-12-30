/**
 * Toast notification system
 */
import type { ToastType } from '../types';

/**
 * Toast notification manager
 */
class ToastManager {
  private container: HTMLDivElement | null = null;

  constructor() {
    this.init();
  }

  /**
   * Initialize toast container
   */
  private init(): void {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'toast-container';
      this.container.className = 'toast-container';
      document.body.appendChild(this.container);
    }
  }

  /**
   * Show a toast notification
   * @param message - Message to display
   * @param type - Toast type (success, error, warning, info)
   * @param duration - Duration in milliseconds (default: 3000)
   */
  show(message: string, type: ToastType = 'info', duration = 3000): HTMLDivElement {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    // Create icon element
    const iconSpan = document.createElement('span');
    iconSpan.className = 'toast-icon';
    iconSpan.textContent = this.getIcon(type);

    // Create message element
    const messageSpan = document.createElement('span');
    messageSpan.className = 'toast-message';
    messageSpan.textContent = message;

    // Create close button
    const closeBtn = document.createElement('button');
    closeBtn.className = 'toast-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => this.dismiss(toast));

    // Assemble toast
    toast.appendChild(iconSpan);
    toast.appendChild(messageSpan);
    toast.appendChild(closeBtn);

    // Add to container
    if (this.container) {
      this.container.appendChild(toast);
    }

    // Trigger animation
    requestAnimationFrame(() => {
      toast.classList.add('toast-show');
    });

    // Auto dismiss
    if (duration > 0) {
      setTimeout(() => this.dismiss(toast), duration);
    }

    return toast;
  }

  /**
   * Get icon for toast type
   */
  private getIcon(type: ToastType): string {
    switch (type) {
      case 'success':
        return '✓';
      case 'error':
        return '✕';
      case 'warning':
        return '⚠';
      case 'info':
        return 'ℹ';
      default:
        return 'ℹ';
    }
  }

  /**
   * Dismiss a toast
   */
  dismiss(toast: HTMLDivElement): void {
    if (!toast || !toast.parentNode) return;

    toast.classList.remove('toast-show');
    toast.classList.add('toast-hide');

    // Remove after animation
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 300);
  }

  // Convenience methods
  success(message: string, duration?: number): HTMLDivElement {
    return this.show(message, 'success', duration);
  }

  error(message: string, duration = 5000): HTMLDivElement {
    return this.show(message, 'error', duration);
  }

  warning(message: string, duration = 4000): HTMLDivElement {
    return this.show(message, 'warning', duration);
  }

  info(message: string, duration?: number): HTMLDivElement {
    return this.show(message, 'info', duration);
  }
}

// Create and export singleton instance
export const toast = new ToastManager();
