// Map utility functions
// Depends on: utils.js (STATUS_COLORS, STATUS_LABELS, DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM)

/**
 * Initialize a Leaflet map with OpenStreetMap tiles
 * @param {string} elementId - DOM element ID for the map
 * @param {Object} options - Map options
 * @param {number[]} options.center - [lat, lng] for initial center
 * @param {number} options.zoom - Initial zoom level
 * @returns {L.Map} Leaflet map instance
 */
function initMap(elementId, options = {}) {
    const center = options.center || window.DEFAULT_MAP_CENTER;
    const zoom = options.zoom || window.DEFAULT_MAP_ZOOM;

    const map = L.map(elementId).setView(center, zoom);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);

    return map;
}

/**
 * Create a circle marker for an order
 * @param {Object} order - Order object with lat, lng, status
 * @param {L.Map} map - Leaflet map instance
 * @param {Object} options - Marker options
 * @param {number} options.radius - Circle radius (default: 10)
 * @param {number} options.weight - Border weight (default: 2)
 * @returns {L.CircleMarker} Leaflet circle marker
 */
function createOrderMarker(order, map, options = {}) {
    const color = window.STATUS_COLORS[order.status] || '#3498db';
    const radius = options.radius || 10;
    const weight = options.weight || 2;

    const marker = L.circleMarker([order.lat, order.lng], {
        radius: radius,
        fillColor: color,
        color: '#fff',
        weight: weight,
        opacity: 1,
        fillOpacity: 0.8
    });

    if (map) {
        marker.addTo(map);
    }

    return marker;
}

/**
 * Create popup HTML content for an order
 * @param {Object} order - Order object
 * @param {Object} options - Popup options
 * @param {boolean} options.showDetailButton - Show detail button (default: false)
 * @returns {string} HTML string for popup
 */
function createOrderPopup(order, options = {}) {
    const status = window.STATUS_LABELS[order.status] || order.status;
    const amount = formatCurrency(order.amount);

    let html = `
        <strong>#${order.id}</strong><br>
        ${order.address}<br>
        <strong>ステータス:</strong> ${status}<br>
    `;

    if (amount !== '-') {
        html += `<strong>金額:</strong> ${amount}<br>`;
    }

    if (options.showDetailButton) {
        html += `
            <button class="popup-detail-btn" data-order-id="${order.id}"
                style="margin-top: 0.5rem; padding: 0.5rem 1rem; background: #3498db; color: white; border: none; border-radius: 4px; cursor: pointer;">
                詳細を見る
            </button>
        `;
    }

    return html;
}

/**
 * Clear all markers from map
 * @param {L.Marker[]} markers - Array of markers
 * @param {L.Map} map - Leaflet map instance
 */
function clearMarkers(markers, map) {
    markers.forEach(marker => map.removeLayer(marker));
}

/**
 * Fit map bounds to show all markers
 * @param {L.Map} map - Leaflet map instance
 * @param {Array} bounds - Array of [lat, lng] coordinates
 * @param {Object} options - fitBounds options
 */
function fitMapBounds(map, bounds, options = { padding: [50, 50] }) {
    if (bounds.length > 0) {
        map.fitBounds(bounds, options);
    }
}
