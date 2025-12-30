require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const axios = require('axios');
const rateLimit = require('express-rate-limit');

const app = express();
const port = process.env.PORT || 3001;

// Database connection
const pool = new Pool({
  host: process.env.DB_HOST || 'db',
  port: process.env.DB_PORT || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'pindeli'
});

app.use(cors());
app.use(express.json());

// Rate limiting middleware
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: { error: 'Too many requests from this IP, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Apply rate limiting to all API routes
app.use('/api/', limiter);

// Stricter rate limiting for geocoding (external API)
// Nominatim policy: at most 1 request per second
const geocodeLimiter = rateLimit({
  windowMs: 1000, // 1 second
  max: 1, // Limit to 1 geocoding request per second (per IP)
  message: { error: 'Too many geocoding requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Geocoding endpoint (using OpenStreetMap Nominatim)
// Note: Nominatim Usage Policy requires at most 1 request per second
// See: https://operations.osmfoundation.org/policies/nominatim/
app.post('/api/geocode', geocodeLimiter, async (req, res) => {
  try {
    const { address } = req.body;
    if (!address) {
      return res.status(400).json({ error: 'Address is required' });
    }

    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: address,
        format: 'json',
        limit: 1
      },
      headers: {
        'User-Agent': 'PinDeli/1.0 (Delivery Tracking Application)'
      }
    });

    if (response.data && response.data.length > 0) {
      const result = response.data[0];
      res.json({
        lat: parseFloat(result.lat),
        lng: parseFloat(result.lon),
        displayName: result.display_name
      });
    } else {
      res.status(404).json({ error: 'Address not found' });
    }
  } catch (error) {
    console.error('Geocoding error:', error);
    res.status(500).json({ error: 'Geocoding failed' });
  }
});

// Get all orders
app.get('/api/orders', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM orders ORDER BY created_at DESC'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// Get single order
app.get('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      'SELECT * FROM orders WHERE id = $1',
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const historyResult = await pool.query(
      'SELECT * FROM status_history WHERE order_id = $1 ORDER BY changed_at DESC',
      [id]
    );

    res.json({
      ...result.rows[0],
      history: historyResult.rows
    });
  } catch (error) {
    console.error('Error fetching order:', error);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// Create order
app.post('/api/orders', async (req, res) => {
  try {
    const { address, lat, lng, amount, eta, duration, note } = req.body;
    
    if (!address || !lat || !lng) {
      return res.status(400).json({ error: 'Address, lat, and lng are required' });
    }

    const result = await pool.query(
      `INSERT INTO orders (address, lat, lng, amount, eta, duration, note, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING *`,
      [address, lat, lng, amount, eta, duration, note]
    );

    const order = result.rows[0];

    // Record initial status
    await pool.query(
      `INSERT INTO status_history (order_id, status, note)
       VALUES ($1, 'pending', 'Order created')`,
      [order.id]
    );

    res.status(201).json(order);
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// Update order status
app.patch('/api/orders/:id/status', async (req, res) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const { status, note } = req.body;
    
    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE orders SET status = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [status, id]
    );

    if (result.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Order not found' });
    }

    await client.query(
      `INSERT INTO status_history (order_id, status, note)
       VALUES ($1, $2, $3)`,
      [id, status, note || `Status changed to ${status}`]
    );

    await client.query('COMMIT');

    res.json(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error updating order status:', error);
    res.status(500).json({ error: 'Failed to update order status' });
  } finally {
    client.release();
  }
});

// Update order
app.put('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { address, lat, lng, amount, eta, duration, note } = req.body;
    
    const result = await pool.query(
      `UPDATE orders 
       SET address = COALESCE($1, address),
           lat = COALESCE($2, lat),
           lng = COALESCE($3, lng),
           amount = COALESCE($4, amount),
           eta = COALESCE($5, eta),
           duration = COALESCE($6, duration),
           note = COALESCE($7, note),
           updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [address, lat, lng, amount, eta, duration, note, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating order:', error);
    res.status(500).json({ error: 'Failed to update order' });
  }
});

// Delete order
app.delete('/api/orders/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Foreign key constraint with ON DELETE CASCADE will handle status_history deletion
    const result = await pool.query('DELETE FROM orders WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json({ message: 'Order deleted successfully' });
  } catch (error) {
    console.error('Error deleting order:', error);
    res.status(500).json({ error: 'Failed to delete order' });
  }
});

app.listen(port, () => {
  console.log(`API server listening on port ${port}`);
});
