// Get order ID from URL
const urlParams = new URLSearchParams(window.location.search);
const orderId = urlParams.get('id');

if (!orderId) {
    window.location.href = 'orders.html';
}

// Load order details
async function loadOrderDetail() {
    try {
        const response = await fetch(`${API_BASE_URL}/orders/${orderId}`);
        if (!response.ok) {
            throw new Error('Order not found');
        }
        
        const order = await response.json();
        displayOrderDetail(order);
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
                <button onclick="openNavigation()" class="btn-primary">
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
    
    // Initialize map
    const map = L.map('map').setView([order.lat, order.lng], 15);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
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

// Open navigation
function openNavigation() {
    const urlParams = new URLSearchParams(window.location.search);
    const orderId = urlParams.get('id');
    
    fetch(`${API_BASE_URL}/orders/${orderId}`)
        .then(response => response.json())
        .then(order => {
            const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
            
            if (isMobile) {
                window.location.href = `google.navigation:q=${order.lat},${order.lng}`;
                setTimeout(() => {
                    window.open(`https://www.google.com/maps/dir/?api=1&destination=${order.lat},${order.lng}`, '_blank');
                }, 1000);
            } else {
                window.open(`https://www.google.com/maps/dir/?api=1&destination=${order.lat},${order.lng}`, '_blank');
            }
        })
        .catch(error => {
            console.error('Error opening navigation:', error);
            alert('ナビゲーションの起動に失敗しました');
        });
}

// Initial load
loadOrderDetail();
