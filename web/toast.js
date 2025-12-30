// Toast notification system
// Replaces alert() with non-blocking notifications

/**
 * Toast notification types
 */
const ToastType = {
    SUCCESS: 'success',
    ERROR: 'error',
    WARNING: 'warning',
    INFO: 'info'
};

/**
 * Toast notification manager
 */
class ToastManager {
    constructor() {
        this.container = null;
        this.init();
    }

    /**
     * Initialize toast container
     */
    init() {
        // Create container if it doesn't exist
        if (!this.container) {
            this.container = document.createElement('div');
            this.container.id = 'toast-container';
            this.container.className = 'toast-container';
            document.body.appendChild(this.container);
        }
    }

    /**
     * Show a toast notification
     * @param {string} message - Message to display
     * @param {string} type - Toast type (success, error, warning, info)
     * @param {number} duration - Duration in milliseconds (default: 3000)
     */
    show(message, type = ToastType.INFO, duration = 3000) {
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
        this.container.appendChild(toast);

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
     * @param {string} type - Toast type
     * @returns {string} Icon emoji
     */
    getIcon(type) {
        switch (type) {
            case ToastType.SUCCESS: return '✓';
            case ToastType.ERROR: return '✕';
            case ToastType.WARNING: return '⚠';
            case ToastType.INFO: return 'ℹ';
            default: return 'ℹ';
        }
    }

    /**
     * Dismiss a toast
     * @param {HTMLElement} toast - Toast element to dismiss
     */
    dismiss(toast) {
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
    success(message, duration) {
        return this.show(message, ToastType.SUCCESS, duration);
    }

    error(message, duration = 5000) {
        return this.show(message, ToastType.ERROR, duration);
    }

    warning(message, duration = 4000) {
        return this.show(message, ToastType.WARNING, duration);
    }

    info(message, duration) {
        return this.show(message, ToastType.INFO, duration);
    }
}

// Create global toast instance
window.toast = new ToastManager();

// Convenience global functions
window.showToast = (message, type, duration) => window.toast.show(message, type, duration);
window.showSuccess = (message, duration) => window.toast.success(message, duration);
window.showError = (message, duration) => window.toast.error(message, duration);
window.showWarning = (message, duration) => window.toast.warning(message, duration);
window.showInfo = (message, duration) => window.toast.info(message, duration);
