const express = require('express');
const router = express.Router();

const ordersRouter = require('./orders');
const geocodeRouter = require('./geocode');

// Health check
router.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

// Mount routers
router.use('/orders', ordersRouter);
router.use('/geocode', geocodeRouter);

module.exports = router;
