-- Tenant schema template
-- Usage: Replace {{schema_name}} with actual schema name (e.g., tenant_suzukiya)

CREATE SCHEMA IF NOT EXISTS {{schema_name}};

-- Orders table with encrypted PII fields
CREATE TABLE IF NOT EXISTS {{schema_name}}.orders (
    id SERIAL PRIMARY KEY,
    -- Encrypted fields (Base64-encoded ciphertext)
    customer_name_encrypted TEXT,
    address_encrypted TEXT NOT NULL,
    lat_encrypted TEXT NOT NULL,
    lng_encrypted TEXT NOT NULL,
    amount_encrypted TEXT,
    -- Non-encrypted fields
    eta TIMESTAMP,
    duration INTEGER,
    status VARCHAR(50) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'delivering', 'delivered', 'completed')),
    note TEXT,
    -- Encryption metadata
    encryption_iv TEXT NOT NULL,
    encryption_key_version INTEGER NOT NULL DEFAULT 1,
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Status history table with encrypted received_amount
CREATE TABLE IF NOT EXISTS {{schema_name}}.status_history (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL
        REFERENCES {{schema_name}}.orders(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL,
    note TEXT,
    received_amount_encrypted TEXT,
    encryption_iv TEXT,
    changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON {{schema_name}}.orders(status);
CREATE INDEX IF NOT EXISTS idx_status_history_order_id
    ON {{schema_name}}.status_history(order_id);
