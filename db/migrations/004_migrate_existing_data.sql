-- Migrate existing single-tenant data to default tenant schema
-- Prerequisites: 003_shared_schema.sql and tenant_template.sql must be applied first

-- 1. Register default tenant in shared schema
INSERT INTO shared.tenants (slug, display_name, schema_name, keycloak_realm)
VALUES ('default', 'デフォルトテナント', 'tenant_default', 'suzukiya')
ON CONFLICT (slug) DO NOTHING;

-- 2. Create tenant_default schema (run tenant_template.sql with schema_name=tenant_default first)
-- This migration assumes tenant_default schema already exists via provisioning

-- 3. Copy existing orders to new encrypted format (plaintext migration)
-- encryption_iv='PLAINTEXT' and key_version=0 marks data as not yet encrypted
INSERT INTO tenant_default.orders (
    id, customer_name_encrypted, address_encrypted,
    lat_encrypted, lng_encrypted, amount_encrypted,
    eta, duration, status, note,
    encryption_iv, encryption_key_version,
    created_at, updated_at
)
SELECT
    id, customer_name, address,
    lat::TEXT, lng::TEXT, amount::TEXT,
    eta, duration, status, note,
    'PLAINTEXT', 0,
    created_at, updated_at
FROM public.orders
ON CONFLICT DO NOTHING;

-- 4. Copy status_history
INSERT INTO tenant_default.status_history (
    id, order_id, status, note,
    received_amount_encrypted, encryption_iv, changed_at
)
SELECT
    id, order_id, status, note,
    received_amount::TEXT, 'PLAINTEXT', changed_at
FROM public.status_history
ON CONFLICT DO NOTHING;

-- 5. Sync sequences
SELECT setval('tenant_default.orders_id_seq',
    GREATEST((SELECT COALESCE(MAX(id), 0) FROM tenant_default.orders), 1));
SELECT setval('tenant_default.status_history_id_seq',
    GREATEST((SELECT COALESCE(MAX(id), 0) FROM tenant_default.status_history), 1));
