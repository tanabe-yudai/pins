-- Store order contents encrypted by the browser, and let invitations name administrators.
-- Existing plaintext orders stay as they are until a browser that holds the store key
-- encrypts them.
BEGIN;

CREATE TABLE IF NOT EXISTS store (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    key_id TEXT
);
INSERT INTO store DEFAULT VALUES ON CONFLICT DO NOTHING;

ALTER TABLE invitations ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'member'
    CHECK (role IN ('admin', 'member'));

ALTER TABLE orders ADD COLUMN IF NOT EXISTS encrypted_data TEXT;
ALTER TABLE orders ALTER COLUMN address DROP NOT NULL;
ALTER TABLE orders ALTER COLUMN lat DROP NOT NULL;
ALTER TABLE orders ALTER COLUMN lng DROP NOT NULL;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_no_plaintext_when_encrypted;
ALTER TABLE orders ADD CONSTRAINT orders_no_plaintext_when_encrypted CHECK (
    encrypted_data IS NULL
    OR num_nonnulls(customer_name, address, lat, lng, amount, eta, duration, note) = 0
);

ALTER TABLE status_history ADD COLUMN IF NOT EXISTS encrypted_data TEXT;
ALTER TABLE status_history DROP CONSTRAINT IF EXISTS status_history_no_plaintext_when_encrypted;
ALTER TABLE status_history ADD CONSTRAINT status_history_no_plaintext_when_encrypted CHECK (
    encrypted_data IS NULL OR num_nonnulls(note, received_amount) = 0
);

COMMIT;
