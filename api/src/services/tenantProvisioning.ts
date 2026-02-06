/**
 * Tenant Provisioning Service
 * Handles creation of tenant schemas and Keycloak realms
 */
import * as fs from 'fs';
import * as path from 'path';
import pool from '../config/database';

const SCHEMA_NAME_PATTERN = /^[a-z][a-z0-9_]{0,62}$/;

/**
 * Get Keycloak admin token
 */
async function getKeycloakAdminToken(): Promise<{ token: string; baseUrl: string } | null> {
  const keycloakBaseUrl =
    process.env.KEYCLOAK_BASE_URL || process.env.OIDC_ISSUER_URL?.replace(/\/realms\/.*$/, '');

  if (!keycloakBaseUrl) return null;

  const adminUser = process.env.KEYCLOAK_ADMIN || 'admin';
  const adminPassword = process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin';

  const tokenResponse = await fetch(
    `${keycloakBaseUrl}/realms/master/protocol/openid-connect/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'admin-cli',
        username: adminUser,
        password: adminPassword,
      }),
    }
  );

  if (!tokenResponse.ok) return null;

  const { access_token } = (await tokenResponse.json()) as { access_token: string };
  return { token: access_token, baseUrl: keycloakBaseUrl };
}

/**
 * Create a tenant database schema from the template
 */
export async function createTenantSchema(schemaName: string): Promise<void> {
  if (!SCHEMA_NAME_PATTERN.test(schemaName)) {
    throw new Error(`Invalid schema name: ${schemaName}`);
  }

  // Read tenant template SQL
  const templatePath = path.resolve(__dirname, '../../db/tenant_template.sql');
  let templateSql = fs.readFileSync(templatePath, 'utf-8');

  // Replace placeholder with actual schema name
  templateSql = templateSql.replace(/\{\{schema_name\}\}/g, schemaName);

  // Execute template SQL
  await pool.query(templateSql);

  console.log(`Tenant schema created: ${schemaName}`);
}

/**
 * Provision Keycloak realm for a tenant
 * Creates realm, client, and optional initial admin user
 */
export async function provisionKeycloakRealm(
  realmName: string,
  adminEmail?: string,
  adminUsername?: string
): Promise<void> {
  const keycloakBaseUrl = process.env.KEYCLOAK_BASE_URL || process.env.OIDC_ISSUER_URL?.replace(/\/realms\/.*$/, '');

  if (!keycloakBaseUrl) {
    console.warn('Keycloak URL not configured, skipping realm provisioning');
    return;
  }

  const adminUser = process.env.KEYCLOAK_ADMIN || 'admin';
  const adminPassword = process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin';

  // Get admin token
  const tokenResponse = await fetch(
    `${keycloakBaseUrl}/realms/master/protocol/openid-connect/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: 'admin-cli',
        username: adminUser,
        password: adminPassword,
      }),
    }
  );

  if (!tokenResponse.ok) {
    throw new Error(`Keycloak admin login failed: ${tokenResponse.status}`);
  }

  const { access_token } = await tokenResponse.json() as { access_token: string };
  const authHeaders = {
    'Authorization': `Bearer ${access_token}`,
    'Content-Type': 'application/json',
  };

  // 1. Create realm
  const realmResponse = await fetch(`${keycloakBaseUrl}/admin/realms`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      realm: realmName,
      enabled: true,
      displayName: realmName,
    }),
  });

  if (!realmResponse.ok && realmResponse.status !== 409) {
    throw new Error(`Failed to create realm: ${realmResponse.status}`);
  }

  // 2. Create client
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const clientResponse = await fetch(
    `${keycloakBaseUrl}/admin/realms/${realmName}/clients`,
    {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        clientId: 'pindeli-app',
        enabled: true,
        clientAuthenticatorType: 'client-secret',
        directAccessGrantsEnabled: true,
        redirectUris: [`${frontendUrl}/*`],
        webOrigins: [frontendUrl],
        publicClient: false,
      }),
    }
  );

  if (!clientResponse.ok && clientResponse.status !== 409) {
    console.warn(`Failed to create client: ${clientResponse.status}`);
  }

  // 3. Create initial admin user if email provided
  if (adminEmail && adminUsername) {
    const userResponse = await fetch(
      `${keycloakBaseUrl}/admin/realms/${realmName}/users`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          username: adminUsername,
          email: adminEmail,
          enabled: true,
          requiredActions: ['UPDATE_PASSWORD'],
        }),
      }
    );

    if (!userResponse.ok && userResponse.status !== 409) {
      console.warn(`Failed to create admin user: ${userResponse.status}`);
    }
  }

  console.log(`Keycloak realm provisioned: ${realmName}`);
}

/**
 * Ensure an OIDC client exists in a Keycloak realm
 * Creates the client with the configured secret if it doesn't exist
 */
export async function ensureKeycloakClient(realmName: string): Promise<void> {
  const admin = await getKeycloakAdminToken();
  if (!admin) return;

  const clientId = process.env.OIDC_CLIENT_ID || 'pindeli-app';
  const clientSecret = process.env.OIDC_CLIENT_SECRET;
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

  const authHeaders = {
    Authorization: `Bearer ${admin.token}`,
    'Content-Type': 'application/json',
  };

  // 1. Create OIDC client
  const clientResponse = await fetch(`${admin.baseUrl}/admin/realms/${realmName}/clients`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      clientId,
      enabled: true,
      clientAuthenticatorType: 'client-secret',
      secret: clientSecret,
      directAccessGrantsEnabled: true,
      redirectUris: [`${frontendUrl}/*`],
      webOrigins: [frontendUrl, '+'],
      publicClient: false,
    }),
  });

  if (clientResponse.ok) {
    console.log(`Keycloak client '${clientId}' created in realm '${realmName}'`);
  } else if (clientResponse.status !== 409) {
    console.warn(
      `Failed to create client '${clientId}' in realm '${realmName}': ${clientResponse.status}`
    );
  }

  // 2. Make firstName/lastName optional in User Profile
  //    (Keycloak 24 defaults require these, blocking Direct Access Grant)
  await relaxUserProfile(admin.baseUrl, authHeaders, realmName);
}

/**
 * Make firstName/lastName optional in the realm's User Profile
 * Keycloak 24 requires these by default, which blocks password grant for users
 * that don't have them set.
 */
async function relaxUserProfile(
  baseUrl: string,
  authHeaders: Record<string, string>,
  realmName: string
): Promise<void> {
  try {
    const profileRes = await fetch(`${baseUrl}/admin/realms/${realmName}/users/profile`, {
      headers: authHeaders,
    });
    if (!profileRes.ok) return;

    const profile = (await profileRes.json()) as {
      attributes: Array<{ name: string; required?: Record<string, unknown> }>;
    };

    let changed = false;
    for (const attr of profile.attributes) {
      if ((attr.name === 'firstName' || attr.name === 'lastName') && attr.required) {
        delete attr.required;
        changed = true;
      }
    }

    if (!changed) return;

    const updateRes = await fetch(`${baseUrl}/admin/realms/${realmName}/users/profile`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify(profile),
    });

    if (updateRes.ok) {
      console.log(`User profile relaxed (firstName/lastName optional) for realm '${realmName}'`);
    }
  } catch {
    // Non-critical: user profile relaxation failed
  }
}

/**
 * Check if a Keycloak realm exists
 */
export async function checkKeycloakRealmExists(realmName: string): Promise<boolean> {
  try {
    const admin = await getKeycloakAdminToken();
    if (!admin) return false;

    const realmResponse = await fetch(`${admin.baseUrl}/admin/realms/${realmName}`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });

    return realmResponse.ok;
  } catch {
    return false;
  }
}
