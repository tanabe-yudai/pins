// API Configuration
const API_BASE_URL = window.location.hostname === 'localhost' 
    ? 'http://localhost:3001/api'
    : '/api';

// Status labels and colors
const STATUS_LABELS = {
    pending: '待機中',
    delivering: '配達中',
    delivered: '配達済',
    completed: '下げ膳済'
};

const STATUS_COLORS = {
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
    if (isMobileDevice()) {
        // Try Google Maps app first
        window.location.href = `google.navigation:q=${lat},${lng}`;
        
        // Fallback to web version after a delay
        setTimeout(() => {
            window.open(getGoogleMapsUrl(lat, lng), '_blank');
        }, 1000);
    } else {
        // Desktop: open in new tab
        window.open(getGoogleMapsUrl(lat, lng), '_blank');
    }
}
