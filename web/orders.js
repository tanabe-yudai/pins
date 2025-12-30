// Orders list page (orders.html)
// Depends on: utils.js, map-utils.js, api-client.js

// Initialize map
const map = initMap('map');
let allOrders = [];
let currentFilter = 'all';
let markers = [];

// Load orders
async function loadOrders() {
    try {
        allOrders = await apiClient.getOrders();
        displayOrders();
        displayMap();
    } catch (error) {
        console.error('Error loading orders:', error);
        alert('案件の読み込みに失敗しました');
    }
}

// Filter orders by status
function getFilteredOrders() {
    return currentFilter === 'all'
        ? allOrders
        : allOrders.filter(order => order.status === currentFilter);
}

// Display orders list
function displayOrders() {
    const filteredOrders = getFilteredOrders();
    const ordersList = document.getElementById('ordersList');

    if (filteredOrders.length === 0) {
        ordersList.innerHTML = '<div class="empty-state">案件がありません</div>';
        return;
    }

    ordersList.innerHTML = filteredOrders.map(order => `
        <div class="order-card status-${order.status}" data-order-id="${order.id}">
            <div class="order-header">
                <span class="order-id">#${order.id}</span>
                <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
            </div>
            <div class="order-address">${order.address}</div>
            <div class="order-meta">
                <span>💰 ${formatCurrency(order.amount)}</span>
                <span>🕐 ${formatDate(order.eta)}</span>
                ${order.duration ? `<span>⏱️ ${formatDuration(order.duration)}</span>` : ''}
            </div>
            ${order.note ? `<div style="margin-top: 0.5rem; font-size: 0.9rem; color: #777;">📝 ${order.note}</div>` : ''}
        </div>
    `).join('');

    // Add event listeners to order cards
    document.querySelectorAll('.order-card').forEach(card => {
        card.addEventListener('click', () => {
            const orderId = card.getAttribute('data-order-id');
            if (orderId) {
                goToDetail(orderId);
            }
        });
    });
}

// Display map markers
function displayMap() {
    // Clear existing markers
    clearMarkers(markers, map);
    markers = [];

    const filteredOrders = getFilteredOrders();
    if (filteredOrders.length === 0) return;

    const bounds = [];

    filteredOrders.forEach(order => {
        const marker = createOrderMarker(order, map);
        marker.bindPopup(createOrderPopup(order, { showDetailButton: true }));

        // Bind click event after popup opens
        marker.on('popupopen', function(e) {
            const popup = e.popup.getElement();
            if (popup) {
                const btn = popup.querySelector('.popup-detail-btn');
                if (btn) {
                    btn.addEventListener('click', function() {
                        const id = btn.getAttribute('data-order-id');
                        if (id) {
                            goToDetail(id);
                        }
                    });
                }
            }
        });

        markers.push(marker);
        bounds.push([order.lat, order.lng]);
    });

    // Fit map to show all markers
    fitMapBounds(map, bounds);
}

// Filter buttons
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.dataset.status;
        displayOrders();
        displayMap();
    });
});

// Navigate to detail page
function goToDetail(orderId) {
    window.location.href = `detail.html?id=${orderId}`;
}

// Initial load
loadOrders();

// Auto-refresh
setInterval(loadOrders, AUTO_REFRESH_INTERVAL);
