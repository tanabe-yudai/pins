// API Client
// Depends on: utils.js (API_BASE_URL)

/**
 * API Client for Pin-Deli backend
 */
class ApiClient {
    constructor(baseUrl, apiKey = null) {
        this.baseUrl = baseUrl;
        this.apiKey = apiKey;
    }

    /**
     * Make an API request
     * @param {string} endpoint - API endpoint
     * @param {Object} options - Fetch options
     * @returns {Promise<any>} Response data
     */
    async request(endpoint, options = {}) {
        const headers = {
            'Content-Type': 'application/json',
            ...options.headers
        };

        if (this.apiKey) {
            headers['X-API-Key'] = this.apiKey;
        }

        try {
            const response = await fetch(`${this.baseUrl}${endpoint}`, {
                ...options,
                headers
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                const error = new Error(errorData.error || `HTTP ${response.status}`);
                error.status = response.status;
                throw error;
            }

            return response.json();
        } catch (error) {
            console.error(`API Error [${endpoint}]:`, error);
            throw error;
        }
    }

    // Orders API

    /**
     * Get all orders
     * @returns {Promise<Array>} List of orders
     */
    getOrders() {
        return this.request('/orders');
    }

    /**
     * Get a single order by ID
     * @param {number|string} id - Order ID
     * @returns {Promise<Object>} Order with history
     */
    getOrder(id) {
        return this.request(`/orders/${id}`);
    }

    /**
     * Create a new order
     * @param {Object} data - Order data
     * @returns {Promise<Object>} Created order
     */
    createOrder(data) {
        return this.request('/orders', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    }

    /**
     * Update an order
     * @param {number|string} id - Order ID
     * @param {Object} data - Update data
     * @returns {Promise<Object>} Updated order
     */
    updateOrder(id, data) {
        return this.request(`/orders/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    }

    /**
     * Update order status
     * @param {number|string} id - Order ID
     * @param {string} status - New status
     * @param {string} note - Optional note
     * @returns {Promise<Object>} Updated order
     */
    updateOrderStatus(id, status, note = null) {
        return this.request(`/orders/${id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status, note })
        });
    }

    /**
     * Delete an order
     * @param {number|string} id - Order ID
     * @returns {Promise<Object>} Deletion result
     */
    deleteOrder(id) {
        return this.request(`/orders/${id}`, {
            method: 'DELETE'
        });
    }

    // Geocoding API

    /**
     * Geocode an address to coordinates
     * @param {string} address - Address to geocode
     * @returns {Promise<Object>} {lat, lng, displayName}
     */
    geocode(address) {
        return this.request('/geocode', {
            method: 'POST',
            body: JSON.stringify({ address })
        });
    }

    // Health API

    /**
     * Check API health
     * @returns {Promise<Object>} Health status
     */
    health() {
        return this.request('/health');
    }
}

// Create global API client instance
window.apiClient = new ApiClient(window.API_BASE_URL, window.API_KEY || null);
