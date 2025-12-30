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

// Utility functions
function isMobileDevice() {
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
}

function getGoogleMapsUrl(lat, lng) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

function openNavigation(lat, lng) {
    const mapsUrl = getGoogleMapsUrl(lat, lng);
    
    if (isMobileDevice()) {
        // On mobile, just open Google Maps web URL
        // Modern browsers will prompt to open in the app if installed
        window.open(mapsUrl, '_blank');
    } else {
        // Desktop: open in new tab
        window.open(mapsUrl, '_blank');
    }
}
