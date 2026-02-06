-- Create shared schema for multi-tenant SaaS management
CREATE SCHEMA IF NOT EXISTS shared;

-- Tenant management table
CREATE TABLE IF NOT EXISTS shared.tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(63) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    schema_name VARCHAR(63) NOT NULL UNIQUE,
    keycloak_realm VARCHAR(255) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'deleted')),
    settings JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tenants_slug ON shared.tenants(slug);
CREATE INDEX IF NOT EXISTS idx_tenants_status ON shared.tenants(status);

-- Wrapped encryption keys (Envelope Encryption)
-- Each user's KEK-wrapped TMK is stored here
CREATE TABLE IF NOT EXISTS shared.wrapped_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES shared.tenants(id) ON DELETE CASCADE,
    user_sub VARCHAR(255) NOT NULL,
    wrapped_tmk BYTEA NOT NULL,
    tmk_iv BYTEA NOT NULL,
    kek_salt BYTEA NOT NULL,
    kek_iterations INTEGER NOT NULL DEFAULT 600000,
    key_version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(tenant_id, user_sub, key_version)
);

CREATE INDEX IF NOT EXISTS idx_wrapped_keys_tenant_user
    ON shared.wrapped_keys(tenant_id, user_sub);

