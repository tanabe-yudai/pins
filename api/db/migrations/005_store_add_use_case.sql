-- Let a store use the pins for something other than deliveries. The use cases, and the
-- statuses that each of them has, come from plugins, so the database cannot check them.
BEGIN;

ALTER TABLE store ADD COLUMN IF NOT EXISTS use_case TEXT NOT NULL DEFAULT 'delivery';

ALTER TABLE orders ADD COLUMN IF NOT EXISTS use_case TEXT NOT NULL DEFAULT 'delivery';
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;

COMMIT;
