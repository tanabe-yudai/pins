-- Create tenants table (a tenant is one store using Pin-Deli)
CREATE TABLE IF NOT EXISTS tenants (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    is_default BOOLEAN NOT NULL DEFAULT FALSE, -- the operators' own store
    key_id TEXT, -- identifies the store key; the key itself never reaches the server
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS tenants_only_one_default ON tenants(is_default) WHERE is_default;

INSERT INTO tenants (name, is_default) VALUES ('Pin-Deli', TRUE) ON CONFLICT DO NOTHING;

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

-- People who have logged in. The IdP's subject identifies them, because an email can change.
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    issuer TEXT NOT NULL,
    subject TEXT NOT NULL,
    email TEXT NOT NULL,
    name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT users_issuer_subject_key UNIQUE (issuer, subject)
);

-- Emails (in lower case) invited to a tenant. The first login with the email sets
-- user_id; from then on the invitation is the membership of that user.
CREATE TABLE IF NOT EXISTS invitations (
    id SERIAL PRIMARY KEY,
    tenant_id INTEGER NOT NULL REFERENCES tenants(id),
    email TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
    user_id INTEGER REFERENCES users(id),
    invited_by INTEGER NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT invitations_tenant_id_email_key UNIQUE (tenant_id, email)
);

CREATE INDEX IF NOT EXISTS idx_invitations_user_id ON invitations(user_id);

-- Login sessions. The cookie holds the session ID; only its hash is stored here.
CREATE TABLE IF NOT EXISTS sessions (
    id_hash CHAR(64) PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
