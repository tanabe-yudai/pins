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
 * Get the Keycloak internal base URL from OIDC_ISSUER_URL
 * e.g., "http://keycloak:8080/realms/suzukiya" -> "http://keycloak:8080"
 */
function getKeycloakBaseUrl(): string {
  const issuerUrl = process.env.OIDC_ISSUER_URL;
  if (!issuerUrl) {
    throw new Error('OIDC_ISSUER_URL is not configured');
  }
  const url = new URL(issuerUrl);
  return `${url.protocol}//${url.host}`;
}

/**
 * Get the realm name from OIDC_ISSUER_URL
 * e.g., "http://keycloak:8080/realms/suzukiya" -> "suzukiya"
 */
function getRealmName(): string {
  const issuerUrl = process.env.OIDC_ISSUER_URL;
  if (!issuerUrl) {
    throw new Error('OIDC_ISSUER_URL is not configured');
  }
  const match = issuerUrl.match(/\/realms\/([^/]+)$/);
  if (!match) {
    throw new Error('Cannot extract realm name from OIDC_ISSUER_URL');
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
 * Find a user by username in the configured realm
 */
async function findUserByUsername(
  adminToken: string,
  username: string
): Promise<KeycloakUser | null> {
  const baseUrl = getKeycloakBaseUrl();
  const realm = getRealmName();

  const response = await axios.get<KeycloakUser[]>(
    `${baseUrl}/admin/realms/${realm}/users`,
    {
      params: { username, exact: true },
      headers: { Authorization: `Bearer ${adminToken}` },
    }
  );

  return response.data.length > 0 ? response.data[0] : null;
}

/**
 * Reset a user's password and remove UPDATE_PASSWORD required action
 */
export async function changeUserPassword(
  username: string,
  newPassword: string
): Promise<void> {
  const adminToken = await getAdminToken();

  const user = await findUserByUsername(adminToken, username);
  if (!user) {
    throw new Error('ユーザーが見つかりません');
  }

  const baseUrl = getKeycloakBaseUrl();
  const realm = getRealmName();

  // Set new password (temporary: false to avoid re-triggering UPDATE_PASSWORD)
  await axios.put(
    `${baseUrl}/admin/realms/${realm}/users/${user.id}/reset-password`,
    { type: 'password', value: newPassword, temporary: false },
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );

  // Remove UPDATE_PASSWORD from required actions
  const updatedActions = (user.requiredActions || []).filter(
    (action) => action !== 'UPDATE_PASSWORD'
  );
  await axios.put(
    `${baseUrl}/admin/realms/${realm}/users/${user.id}`,
    { requiredActions: updatedActions },
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
}
