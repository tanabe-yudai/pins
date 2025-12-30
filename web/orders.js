// Local references to global variables from utils.js
const API_BASE_URL = window.API_BASE_URL;
const STATUS_LABELS = window.STATUS_LABELS;
const STATUS_COLORS = window.STATUS_COLORS;

// Initialize map
const map = L.map('map').setView([35.6762, 139.6503], 12);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

let allOrders = [];
let currentFilter = 'all';
let markers = [];

// Load orders
async function loadOrders() {
    try {
        const response = await fetch(`${API_BASE_URL}/orders`);
        allOrders = await response.json();
        displayOrders();
        displayMap();
    } catch (error) {
        console.error('Error loading orders:', error);
        alert('案件の読み込みに失敗しました');
    }
}

// Display orders list
function displayOrders() {
    const filteredOrders = currentFilter === 'all' 
        ? allOrders 
        : allOrders.filter(order => order.status === currentFilter);
    
    const ordersList = document.getElementById('ordersList');
    
    if (filteredOrders.length === 0) {
        ordersList.innerHTML = '<div class="empty-state">案件がありません</div>';
        return;
    }
    
    ordersList.innerHTML = filteredOrders.map(order => {
        const eta = order.eta ? new Date(order.eta).toLocaleString('ja-JP') : '-';
        const amount = order.amount ? `¥${order.amount.toLocaleString()}` : '-';
        
        return `
            <div class="order-card status-${order.status}" data-order-id="${order.id}">
                <div class="order-header">
                    <span class="order-id">#${order.id}</span>
                    <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
                </div>
                <div class="order-address">${order.address}</div>
                <div class="order-meta">
                    <span>💰 ${amount}</span>
                    <span>🕐 ${eta}</span>
                    ${order.duration ? `<span>⏱️ ${order.duration}分</span>` : ''}
                </div>
                ${order.note ? `<div style="margin-top: 0.5rem; font-size: 0.9rem; color: #777;">📝 ${order.note}</div>` : ''}
            </div>
        `;
    }).join('');
    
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
    markers.forEach(marker => map.removeLayer(marker));
    markers = [];
    
    const filteredOrders = currentFilter === 'all' 
        ? allOrders 
        : allOrders.filter(order => order.status === currentFilter);
    
    if (filteredOrders.length === 0) return;
    
    const bounds = [];
    
    filteredOrders.forEach(order => {
        const color = STATUS_COLORS[order.status];
        const marker = L.circleMarker([order.lat, order.lng], {
            radius: 10,
            fillColor: color,
            color: '#fff',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.8
        }).addTo(map);
        
        marker.bindPopup(`
            <strong>#${order.id}</strong><br>
            ${order.address}<br>
            <strong>ステータス:</strong> ${STATUS_LABELS[order.status]}<br>
            ${order.amount ? `<strong>金額:</strong> ¥${order.amount.toLocaleString()}<br>` : ''}
            <button class="popup-detail-btn" data-order-id="${order.id}" style="margin-top: 0.5rem; padding: 0.5rem 1rem; background: #3498db; color: white; border: none; border-radius: 4px; cursor: pointer;">詳細を見る</button>
        `);
        
        // Bind click event after popup opens
        marker.on('popupopen', function (e) {
            const popup = e.popup.getElement();
            if (popup) {
                const btn = popup.querySelector('.popup-detail-btn');
                if (btn) {
                    btn.addEventListener('click', function () {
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
    if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [50, 50] });
    }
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

// Auto-refresh every 30 seconds
setInterval(loadOrders, 30000);
