-- Add tenants, and assign every existing order and invitation to the default tenant
BEGIN;

-- Create tenants table (a tenant is one store using Pin-Deli)
CREATE TABLE IF NOT EXISTS tenants (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    is_default BOOLEAN NOT NULL DEFAULT FALSE, -- the operators' own store
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS tenants_only_one_default ON tenants(is_default) WHERE is_default;

INSERT INTO tenants (name, is_default) VALUES ('Pin-Deli', TRUE) ON CONFLICT DO NOTHING;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
UPDATE orders SET tenant_id = (SELECT id FROM tenants WHERE is_default) WHERE tenant_id IS NULL;
ALTER TABLE orders ALTER COLUMN tenant_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_tenant_created_at ON orders(tenant_id, created_at DESC);

ALTER TABLE invitations ADD COLUMN IF NOT EXISTS tenant_id INTEGER REFERENCES tenants(id);
UPDATE invitations SET tenant_id = (SELECT id FROM tenants WHERE is_default) WHERE tenant_id IS NULL;
ALTER TABLE invitations ALTER COLUMN tenant_id SET NOT NULL;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'member'
    CHECK (role IN ('admin', 'member'));
ALTER TABLE invitations DROP CONSTRAINT IF EXISTS invitations_email_key;
ALTER TABLE invitations DROP CONSTRAINT IF EXISTS invitations_tenant_id_email_key;
ALTER TABLE invitations ADD CONSTRAINT invitations_tenant_id_email_key UNIQUE (tenant_id, email);

COMMIT;
