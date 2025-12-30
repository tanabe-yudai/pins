// Local references to global variables from utils.js
const API_BASE_URL = window.API_BASE_URL;
const STATUS_LABELS = window.STATUS_LABELS;
const STATUS_COLORS = window.STATUS_COLORS;

// Initialize map
const map = L.map('map').setView([35.6762, 139.6503], 12);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

let markers = [];
let tempMarker = null; // Track temporary marker for cleanup

// Load existing orders on map
async function loadOrders() {
    try {
        const response = await fetch(`${API_BASE_URL}/orders`);
        const orders = await response.json();
        
        // Clear existing markers
        markers.forEach(marker => map.removeLayer(marker));
        markers = [];
        
        // Add markers for each order
        orders.forEach(order => {
            const color = STATUS_COLORS[order.status] || '#3498db';
            const marker = L.circleMarker([order.lat, order.lng], {
                radius: 8,
                fillColor: color,
                color: '#fff',
                weight: 2,
                opacity: 1,
                fillOpacity: 0.8
            }).addTo(map);
            
            marker.bindPopup(`
                <strong>${order.address}</strong><br>
                ステータス: ${STATUS_LABELS[order.status]}<br>
                金額: ¥${order.amount || '-'}<br>
                ID: #${order.id}
            `);
            
            markers.push(marker);
        });
    } catch (error) {
        console.error('Error loading orders:', error);
        alert('案件の読み込みに失敗しました');
    }
}

// Geocoding
document.getElementById('geocodeBtn').addEventListener('click', async () => {
    const address = document.getElementById('address').value;
    if (!address) {
        alert('住所を入力してください');
        return;
    }
    
    const btn = document.getElementById('geocodeBtn');
    btn.textContent = '検索中...';
    btn.disabled = true;
    
    try {
        const response = await fetch(`${API_BASE_URL}/geocode`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ address })
        });
        
        if (!response.ok) {
            throw new Error('Geocoding failed');
        }
        
        const result = await response.json();
        document.getElementById('lat').value = result.lat;
        document.getElementById('lng').value = result.lng;
        
        // Update map view
        map.setView([result.lat, result.lng], 15);
        
        // Remove previous temporary marker if exists
        if (tempMarker) {
            map.removeLayer(tempMarker);
        }
        
        // Add temporary marker
        tempMarker = L.marker([result.lat, result.lng])
            .addTo(map)
            .bindPopup(address)
            .openPopup();
        
        alert('ジオコーディング成功');
    } catch (error) {
        console.error('Geocoding error:', error);
        alert('ジオコーディングに失敗しました');
    } finally {
        btn.textContent = 'ジオコーディング';
        btn.disabled = false;
    }
});

// Allow clicking on map to set coordinates
map.on('click', (e) => {
    document.getElementById('lat').value = e.latlng.lat.toFixed(6);
    document.getElementById('lng').value = e.latlng.lng.toFixed(6);
    
    // Remove previous temporary marker if exists
    if (tempMarker) {
        map.removeLayer(tempMarker);
    }
    
    tempMarker = L.marker([e.latlng.lat, e.latlng.lng])
        .addTo(map)
        .bindPopup('選択位置')
        .openPopup();
});

// Form submission
document.getElementById('orderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const formData = {
        address: document.getElementById('address').value,
        lat: parseFloat(document.getElementById('lat').value),
        lng: parseFloat(document.getElementById('lng').value),
        amount: parseInt(document.getElementById('amount').value) || null,
        eta: document.getElementById('eta').value || null,
        duration: parseInt(document.getElementById('duration').value) || null,
        note: document.getElementById('note').value || ''
    };
    
    try {
        const response = await fetch(`${API_BASE_URL}/orders`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });
        
        if (!response.ok) {
            throw new Error('Failed to create order');
        }
        
        alert('案件を登録しました');
        document.getElementById('orderForm').reset();
        
        // Reset ETA to 30 minutes from now
        const now = new Date();
        now.setMinutes(now.getMinutes() + 30);
        document.getElementById('eta').value = now.toISOString().slice(0, 16);
        
        loadOrders();
    } catch (error) {
        console.error('Error creating order:', error);
        alert('案件の登録に失敗しました');
    }
});

// Set default ETA to 30 minutes from now
const now = new Date();
now.setMinutes(now.getMinutes() + 30);
document.getElementById('eta').value = now.toISOString().slice(0, 16);

// Initial load
loadOrders();
