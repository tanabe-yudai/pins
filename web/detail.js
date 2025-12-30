// Local references to global variables from utils.js
const API_BASE_URL = window.API_BASE_URL;
const STATUS_LABELS = window.STATUS_LABELS;
const STATUS_COLORS = window.STATUS_COLORS;

// Get order ID from URL
const urlParams = new URLSearchParams(window.location.search);
const orderId = urlParams.get('id');

if (!orderId) {
    window.location.href = 'orders.html';
}

// Store current order data to avoid redundant API calls
let currentOrder = null;

// Load order details
async function loadOrderDetail() {
    try {
        const response = await fetch(`${API_BASE_URL}/orders/${orderId}`);
        if (!response.ok) {
            throw new Error('Order not found');
        }
        
        currentOrder = await response.json();
        displayOrderDetail(currentOrder);
    } catch (error) {
        console.error('Error loading order:', error);
        alert('案件の読み込みに失敗しました');
        window.location.href = 'orders.html';
    }
}

// Display order details
function displayOrderDetail(order) {
    const eta = order.eta ? new Date(order.eta).toLocaleString('ja-JP') : '-';
    const amount = order.amount ? `¥${order.amount.toLocaleString()}` : '-';
    const createdAt = new Date(order.created_at).toLocaleString('ja-JP');
    const updatedAt = new Date(order.updated_at).toLocaleString('ja-JP');
    
    const detailHtml = `
        <div class="detail-section">
            <div class="detail-header">
                <h2>案件 #${order.id}</h2>
                <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
            </div>
            
            <div class="detail-row">
                <div class="detail-label">住所</div>
                <div class="detail-value">${order.address}</div>
            </div>
            
            <div class="detail-row">
                <div class="detail-label">座標</div>
                <div class="detail-value">${order.lat}, ${order.lng}</div>
            </div>
            
            <div class="detail-row">
                <div class="detail-label">金額</div>
                <div class="detail-value">${amount}</div>
            </div>
            
            <div class="detail-row">
                <div class="detail-label">配達予定時刻</div>
                <div class="detail-value">${eta}</div>
            </div>
            
            ${order.duration ? `
                <div class="detail-row">
                    <div class="detail-label">所要時間</div>
                    <div class="detail-value">${order.duration}分</div>
                </div>
            ` : ''}
            
            ${order.note ? `
                <div class="detail-row">
                    <div class="detail-label">備考</div>
                    <div class="detail-value">${order.note}</div>
                </div>
            ` : ''}
            
            <div class="detail-row">
                <div class="detail-label">作成日時</div>
                <div class="detail-value">${createdAt}</div>
            </div>
            
            <div class="detail-row">
                <div class="detail-label">更新日時</div>
                <div class="detail-value">${updatedAt}</div>
            </div>
            
            <div style="margin-top: 1.5rem;">
                <button id="navButton" class="btn-primary">
                    🗺️ ナビゲーションを起動
                </button>
            </div>
        </div>
        
        <div class="detail-section">
            <h3>地図</h3>
            <div id="map" style="height: 400px; margin-top: 1rem;"></div>
        </div>
        
        <div class="detail-section">
            <h3>ステータス履歴</h3>
            <div id="historyList"></div>
        </div>
    `;
    
    document.getElementById('orderDetail').innerHTML = detailHtml;
    
    // Add event listener to navigation button
    const navButton = document.getElementById('navButton');
    if (navButton) {
        navButton.addEventListener('click', openNavigationForOrder);
    }
    
    // Initialize map
    const map = L.map('map').setView([order.lat, order.lng], 15);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    
    const color = STATUS_COLORS[order.status];
    L.circleMarker([order.lat, order.lng], {
        radius: 12,
        fillColor: color,
        color: '#fff',
        weight: 3,
        opacity: 1,
        fillOpacity: 0.8
    }).addTo(map).bindPopup(order.address).openPopup();
    
    // Display history
    const historyHtml = order.history.map(item => {
        const time = new Date(item.changed_at).toLocaleString('ja-JP');
        return `
            <div class="history-item">
                <div class="history-status">
                    <span class="status-badge ${item.status}">${STATUS_LABELS[item.status]}</span>
                </div>
                ${item.note ? `<div style="margin-top: 0.5rem;">${item.note}</div>` : ''}
                <div class="history-time">${time}</div>
            </div>
        `;
    }).join('');
    
    document.getElementById('historyList').innerHTML = historyHtml || '<div class="empty-state">履歴がありません</div>';
}

// Open navigation - uses stored order data to avoid redundant API call
function openNavigationForOrder() {
    if (currentOrder) {
        window.openNavigation(currentOrder.lat, currentOrder.lng);
    } else {
        alert('注文情報の読み込み中です。しばらくお待ちください。');
    }
}

// Initial load
loadOrderDetail();
