// Registration page (index.html)
// Depends on: utils.js, map-utils.js, api-client.js

// Initialize map
const map = initMap('map');
let markers = [];
let tempMarker = null;

// Load existing orders on map
async function loadOrders() {
    try {
        const orders = await apiClient.getOrders();

        // Clear existing markers
        clearMarkers(markers, map);
        markers = [];

        // Add markers for each order
        orders.forEach(order => {
            const marker = createOrderMarker(order, map, { radius: 8 });
            marker.bindPopup(createOrderPopup(order));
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
        const result = await apiClient.geocode(address);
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
        await apiClient.createOrder(formData);
        alert('案件を登録しました');
        document.getElementById('orderForm').reset();
        setDefaultETA();
        loadOrders();
    } catch (error) {
        console.error('Error creating order:', error);
        alert('案件の登録に失敗しました');
    }
});

// Set default ETA to 30 minutes from now
function setDefaultETA() {
    const now = new Date();
    now.setMinutes(now.getMinutes() + 30);
    document.getElementById('eta').value = now.toISOString().slice(0, 16);
}

// Initial setup
setDefaultETA();
loadOrders();
