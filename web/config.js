// This file is deprecated - use utils.js instead
// Keeping for backward compatibility
const API_BASE_URL = window.location.hostname === 'localhost' 
    ? 'http://localhost:3001/api'
    : '/api';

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
