let orders = [];

// Load orders
async function loadOrders() {
    try {
        const response = await fetch(`${API_BASE_URL}/orders`);
        orders = await response.json();
        displayOrders();
    } catch (error) {
        console.error('Error loading orders:', error);
        alert('案件の読み込みに失敗しました');
    }
}

// Display orders
function displayOrders() {
    const activeOrders = orders.filter(order => 
        order.status === 'pending' || order.status === 'delivering' || order.status === 'delivered'
    );
    
    const deliveryList = document.getElementById('deliveryList');
    
    if (activeOrders.length === 0) {
        deliveryList.innerHTML = '<div class="empty-state">配達案件がありません</div>';
        return;
    }
    
    deliveryList.innerHTML = activeOrders.map(order => {
        const eta = order.eta ? new Date(order.eta).toLocaleString('ja-JP') : '-';
        const amount = order.amount ? `¥${order.amount.toLocaleString()}` : '-';
        
        return `
            <div class="delivery-card">
                <div class="order-header">
                    <span class="order-id">#${order.id}</span>
                    <span class="status-badge ${order.status}">${STATUS_LABELS[order.status]}</span>
                </div>
                <div class="order-address" style="margin: 0.5rem 0; font-size: 1.1rem;">
                    📍 ${order.address}
                </div>
                <div class="order-meta" style="margin-bottom: 0.5rem;">
                    <span>💰 ${amount}</span>
                    <span>🕐 ${eta}</span>
                    ${order.duration ? `<span>⏱️ ${order.duration}分</span>` : ''}
                </div>
                ${order.note ? `<div style="padding: 0.5rem; background: #f8f9fa; border-radius: 4px; margin-bottom: 0.5rem;">📝 ${order.note}</div>` : ''}
                
                <div class="delivery-actions">
                    ${order.status === 'pending' ? `
                        <button class="btn-delivering" onclick="updateStatus(${order.id}, 'delivering')">
                            🚚 配達開始
                        </button>
                    ` : ''}
                    ${order.status === 'delivering' ? `
                        <button class="btn-delivered" onclick="updateStatus(${order.id}, 'delivered')">
                            ✅ 出前済
                        </button>
                    ` : ''}
                    ${order.status === 'delivered' ? `
                        <button class="btn-completed" onclick="updateStatus(${order.id}, 'completed')">
                            🍽️ 下げ膳済
                        </button>
                    ` : ''}
                    <button class="btn-nav" onclick="openNavigation(${order.lat}, ${order.lng})">
                        🗺️ ナビ起動
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// Update order status
async function updateStatus(orderId, newStatus) {
    if (!confirm(`ステータスを「${STATUS_LABELS[newStatus]}」に変更しますか？`)) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE_URL}/orders/${orderId}/status`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ status: newStatus })
        });
        
        if (!response.ok) {
            throw new Error('Failed to update status');
        }
        
        alert('ステータスを更新しました');
        loadOrders();
    } catch (error) {
        console.error('Error updating status:', error);
        alert('ステータスの更新に失敗しました');
    }
}

// Open navigation app
function openNavigation(lat, lng) {
    // Try to use Google Maps app on mobile, fallback to web
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    
    if (isMobile) {
        // Try Google Maps app first
        window.location.href = `google.navigation:q=${lat},${lng}`;
        
        // Fallback to web version after a delay
        setTimeout(() => {
            window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
        }, 1000);
    } else {
        // Desktop: open in new tab
        window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
    }
}

// Initial load
loadOrders();

// Auto-refresh every 15 seconds
setInterval(loadOrders, 15000);
