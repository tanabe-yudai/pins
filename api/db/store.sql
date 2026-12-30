-- Everything that belongs to one store. Needs accounts.sql.
-- A plugin that runs several stores applies this file to one schema per store, so do not
-- name a schema here.

-- Settings of the store: always exactly one row
CREATE TABLE IF NOT EXISTS store (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    key_id TEXT, -- identifies the store key; the key itself never reaches the server
    use_case TEXT NOT NULL DEFAULT 'delivery' -- what the pins are for; comes from a plugin
);

INSERT INTO store DEFAULT VALUES ON CONFLICT DO NOTHING;

-- Emails (in lower case) invited by an administrator. The first login with the
-- email sets user_id; from then on the invitation belongs to that user.
CREATE TABLE IF NOT EXISTS invitations (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    user_id INTEGER REFERENCES users(id),
    invited_by INTEGER NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT invitations_email_key UNIQUE (email)
);

CREATE INDEX IF NOT EXISTS idx_invitations_user_id ON invitations(user_id);

-- Pins on the map: orders to deliver, or whatever else the use case records
CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    use_case TEXT NOT NULL DEFAULT 'delivery',
    encrypted_data TEXT, -- order contents, encrypted by the browser
    -- Plaintext columns, only used by orders created before encryption
    customer_name VARCHAR(100),
    address TEXT,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    amount INTEGER,
    eta TIMESTAMP,
    duration INTEGER,
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- one of the statuses of the use case
    note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT orders_no_plaintext_when_encrypted CHECK (
        encrypted_data IS NULL
        OR num_nonnulls(customer_name, address, lat, lng, amount, eta, duration, note) = 0
    )
);

CREATE TABLE IF NOT EXISTS status_history (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL,
    encrypted_data TEXT, -- note and received amount, encrypted by the browser
    note TEXT,
    received_amount INTEGER,
    changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT status_history_no_plaintext_when_encrypted CHECK (
        encrypted_data IS NULL OR num_nonnulls(note, received_amount) = 0
    )
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_status_history_order_id ON status_history(order_id);
