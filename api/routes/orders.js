const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { AppError } = require('../middleware/errorHandler');
const { validateOrder, validateStatus, validateId } = require('../middleware/validators');

// Get all orders
router.get('/', async (req, res, next) => {
    try {
        const result = await pool.query(
            'SELECT * FROM orders ORDER BY created_at DESC'
        );
        res.json(result.rows);
    } catch (error) {
        next(error);
    }
});

// Get single order
router.get('/:id', validateId, async (req, res, next) => {
    try {
        const { id } = req.params;
        const result = await pool.query(
            'SELECT * FROM orders WHERE id = $1',
            [id]
        );

        if (result.rows.length === 0) {
            throw new AppError('案件が見つかりません', 404);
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
        next(error);
    }
});

// Create order
router.post('/', validateOrder, async (req, res, next) => {
    try {
        const { address, lat, lng, amount, eta, duration, note } = req.body;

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
        next(error);
    }
});

// Update order status
router.patch('/:id/status', validateId, validateStatus, async (req, res, next) => {
    const client = await pool.connect();
    try {
        const { id } = req.params;
        const { status, note } = req.body;

        await client.query('BEGIN');

        const result = await client.query(
            `UPDATE orders SET status = $1, updated_at = NOW()
             WHERE id = $2
             RETURNING *`,
            [status, id]
        );

        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            throw new AppError('案件が見つかりません', 404);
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
        next(error);
    } finally {
        client.release();
    }
});

// Update order
router.put('/:id', validateId, async (req, res, next) => {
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
            throw new AppError('案件が見つかりません', 404);
        }

        res.json(result.rows[0]);
    } catch (error) {
        next(error);
    }
});

// Delete order
router.delete('/:id', validateId, async (req, res, next) => {
    try {
        const { id } = req.params;

        // Foreign key constraint with ON DELETE CASCADE will handle status_history deletion
        const result = await pool.query('DELETE FROM orders WHERE id = $1 RETURNING *', [id]);

        if (result.rows.length === 0) {
            throw new AppError('案件が見つかりません', 404);
        }

        res.json({ message: '案件を削除しました' });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
