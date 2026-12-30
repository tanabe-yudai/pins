/**
 * Keycloak Admin REST API Service
 * Uses admin credentials to manage users via Keycloak Admin API
 */
import axios, { AxiosInstance } from 'axios';
import { env } from '../config/env';

interface KeycloakUser {
  id: string;
  username: string;
  email?: string;
  requiredActions?: string[];
}

/**
 * Split the issuer URL into server and realm
 * e.g., "http://keycloak:8080/realms/suzukiya" -> "http://keycloak:8080" and "suzukiya"
 */
function parseIssuerUrl(): { baseUrl: string; realm: string } {
  const { issuerUrl } = env.oidc;
  if (!issuerUrl) {
    throw new Error('OIDC_ISSUER_URL is not configured');
  }
  const realm = issuerUrl.match(/\/realms\/([^/]+)$/)?.[1];
  if (!realm) {
    throw new Error('Cannot extract realm name from OIDC_ISSUER_URL');
  }
  return { baseUrl: new URL(issuerUrl).origin, realm };
}

/**
 * Create a client for the realm's Admin API, authorized with a token from the master realm
 */
async function createAdminClient(): Promise<AxiosInstance> {
  const { baseUrl, realm } = parseIssuerUrl();
  const response = await axios.post(
    `${baseUrl}/realms/master/protocol/openid-connect/token`,
    new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: env.keycloakAdmin.username,
      password: env.keycloakAdmin.password,
    })
  );

  return axios.create({
    baseURL: `${baseUrl}/admin/realms/${realm}`,
    headers: { Authorization: `Bearer ${response.data.access_token}` },
  });
}

/**
 * Reset a user's password and remove UPDATE_PASSWORD required action
 */
export async function changeUserPassword(username: string, newPassword: string): Promise<void> {
  const admin = await createAdminClient();

  const { data: users } = await admin.get<KeycloakUser[]>('/users', {
    params: { username, exact: true },
  });
  const user = users[0];
  if (!user) {
    throw new Error('ユーザーが見つかりません');
  }

  // temporary: false to avoid re-triggering UPDATE_PASSWORD
  await admin.put(`/users/${user.id}/reset-password`, {
    type: 'password',
    value: newPassword,
    temporary: false,
  });

  await admin.put(`/users/${user.id}`, {
    requiredActions: (user.requiredActions || []).filter(action => action !== 'UPDATE_PASSWORD'),
  });
}
