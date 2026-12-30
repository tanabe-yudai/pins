-- Create tenants table (a tenant is one store or business using Pin-Deli)
CREATE TABLE IF NOT EXISTS tenants (
    id SERIAL PRIMARY KEY,
    slug VARCHAR(63) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    key_id TEXT, -- identifies the store key; the key itself never reaches the server
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO tenants (slug, display_name) VALUES ('default', 'Pin-Deli')
ON CONFLICT (slug) DO NOTHING;

-- Create orders table
CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id),
    encrypted_data TEXT, -- order contents, encrypted by the browser
    -- Plaintext columns, only used by orders created before encryption
    customer_name VARCHAR(100),
    address TEXT,
    lat DECIMAL(10, 8),
    lng DECIMAL(11, 8),
    amount INTEGER,
    eta TIMESTAMP,
    duration INTEGER,
    status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivering', 'delivered', 'completed')),
    note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT orders_no_plaintext_when_encrypted CHECK (
        encrypted_data IS NULL
        OR num_nonnulls(customer_name, address, lat, lng, amount, eta, duration, note) = 0
    )
);

-- Create status_history table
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

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_orders_tenant_created_at ON orders(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_status_history_order_id ON status_history(order_id);
