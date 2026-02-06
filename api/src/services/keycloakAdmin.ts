/**
 * Keycloak Admin REST API Service
 * Uses admin credentials to manage users via Keycloak Admin API
 */
import axios from 'axios';

interface KeycloakUser {
  id: string;
  username: string;
  email?: string;
  requiredActions?: string[];
}

/**
 * Get the Keycloak internal base URL
 */
function getKeycloakBaseUrl(): string {
  return (
    process.env.KEYCLOAK_BASE_URL ||
    process.env.OIDC_ISSUER_URL?.replace(/\/realms\/.*$/, '') ||
    'http://keycloak:8080'
  );
}

/**
 * Resolve realm name from parameter or legacy OIDC_ISSUER_URL
 */
function resolveRealm(realm?: string): string {
  if (realm) return realm;
  const issuerUrl = process.env.OIDC_ISSUER_URL;
  const match = issuerUrl?.match(/\/realms\/([^/]+)$/);
  if (!match) {
    throw new Error('Realm not specified and OIDC_ISSUER_URL not configured');
  }
  return match[1];
}

/**
 * Obtain an admin access token from Keycloak's master realm
 */
async function getAdminToken(): Promise<string> {
  const baseUrl = getKeycloakBaseUrl();
  const adminUser = process.env.KEYCLOAK_ADMIN || 'admin';
  const adminPassword = process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin';

  const response = await axios.post(
    `${baseUrl}/realms/master/protocol/openid-connect/token`,
    new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: adminUser,
      password: adminPassword,
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );

  return response.data.access_token;
}

/**
 * Find a user by username in the specified realm
 */
async function findUserByUsername(
  adminToken: string,
  username: string,
  realm: string
): Promise<KeycloakUser | null> {
  const baseUrl = getKeycloakBaseUrl();

  const response = await axios.get<KeycloakUser[]>(`${baseUrl}/admin/realms/${realm}/users`, {
    params: { username, exact: true },
    headers: { Authorization: `Bearer ${adminToken}` },
  });

  return response.data.length > 0 ? response.data[0] : null;
}

/**
 * Reset a user's password and remove UPDATE_PASSWORD required action
 */
export async function changeUserPassword(
  username: string,
  newPassword: string,
  realm?: string
): Promise<void> {
  const resolvedRealm = resolveRealm(realm);
  const adminToken = await getAdminToken();

  const user = await findUserByUsername(adminToken, username, resolvedRealm);
  if (!user) {
    throw new Error('ユーザーが見つかりません');
  }

  const baseUrl = getKeycloakBaseUrl();

  // Set new password (temporary: false to avoid re-triggering UPDATE_PASSWORD)
  await axios.put(
    `${baseUrl}/admin/realms/${resolvedRealm}/users/${user.id}/reset-password`,
    { type: 'password', value: newPassword, temporary: false },
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );

  // Remove UPDATE_PASSWORD from required actions
  const updatedActions = (user.requiredActions || []).filter(
    action => action !== 'UPDATE_PASSWORD'
  );
  await axios.put(
    `${baseUrl}/admin/realms/${resolvedRealm}/users/${user.id}`,
    { requiredActions: updatedActions },
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
}
