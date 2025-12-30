// Global API Configuration
window.API_BASE_URL = window.location.hostname === 'localhost' 
    ? 'http://localhost:3001/api'
    : '/api';

// Global Status labels and colors
window.STATUS_LABELS = {
    pending: '待機中',
    delivering: '配達中',
    delivered: '配達済',
    completed: '下げ膳済'
};

window.STATUS_COLORS = {
    pending: '#f39c12',
    delivering: '#3498db',
    delivered: '#2ecc71',
    completed: '#95a5a6'
};

// Map configuration
window.DEFAULT_MAP_CENTER = [35.6762, 139.6503]; // Tokyo
window.DEFAULT_MAP_ZOOM = 12;

// Auto refresh interval (milliseconds)
window.AUTO_REFRESH_INTERVAL = 30000; // 30 seconds

// API Key (set this value to enable authentication)
// In production, this should be injected via environment variable or config
window.API_KEY = null; // Set to your API key string to enable auth

// Utility functions
function isMobileDevice() {
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

function getGoogleMapsUrl(lat, lng) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

function openNavigation(lat, lng) {
    const mapsUrl = getGoogleMapsUrl(lat, lng);
    window.open(mapsUrl, '_blank');
}

// Format functions
function formatDate(dateString) {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleString('ja-JP');
}

function formatCurrency(amount) {
    if (amount === null || amount === undefined) return '-';
    return `¥${Number(amount).toLocaleString()}`;
}

function formatDuration(minutes) {
    if (minutes === null || minutes === undefined) return '-';
    return `${minutes}分`;
}
