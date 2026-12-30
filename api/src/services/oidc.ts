/**
 * OIDC (OpenID Connect) Service
 * Uses openid-client v5 for OIDC flow and jose for JWT verification
 */
import { Issuer, Client, generators, TokenSet } from 'openid-client';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { env } from '../config/env';
import { TokenUser } from '../types';

const SCOPE = 'openid email profile';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult extends AuthTokens {
  user: TokenUser;
}

/** Reasons Keycloak gives when it refuses a password grant */
export const GRANT_ERROR = {
  passwordChangeRequired: 'Account is not fully set up',
  accountDisabled: 'Account disabled',
} as const;

let oidcClient: Client | null = null;
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

/**
 * Initialize the OIDC client from the environment.
 * On missing settings or a failed discovery, OIDC stays disabled.
 */
export async function initializeOIDC(): Promise<void> {
  const { enabled, issuerUrl, clientId, clientSecret } = env.oidc;

  if (!enabled) {
    console.log('OIDC authentication is disabled');
    return;
  }

  if (!issuerUrl || !clientId || !clientSecret) {
    console.warn('OIDC configuration incomplete, disabling OIDC authentication');
    return;
  }

  try {
    const issuer = await Issuer.discover(issuerUrl);

    // JWKS for JWT verification (uses internal URL for API-to-Keycloak)
    jwks = createRemoteJWKSet(new URL(`${issuerUrl}/protocol/openid-connect/certs`));
    oidcClient = new issuer.Client({
      client_id: clientId,
      client_secret: clientSecret,
      response_types: ['code'],
    });
    console.log(`OIDC initialized with issuer: ${issuerUrl}`);
  } catch (error) {
    console.error('Failed to initialize OIDC:', error);
  }
}

/** Check if OIDC is enabled and configured */
export function isOIDCEnabled(): boolean {
  return oidcClient !== null;
}

function requireClient(): Client {
  if (!oidcClient) {
    throw new Error('OIDC is not initialized');
  }
  return oidcClient;
}

/**
 * Replace the internal Docker hostname with the browser-accessible one
 */
function toBrowserUrl(authUrl: string): string {
  const { issuerUrl, browserIssuerUrl } = env.oidc;
  if (!issuerUrl || !browserIssuerUrl) return authUrl;

  try {
    const url = new URL(authUrl);
    const browserUrl = new URL(browserIssuerUrl);
    // Only adjust the URL if it matches the internal issuer origin
    if (url.origin !== new URL(issuerUrl).origin) return authUrl;

    url.protocol = browserUrl.protocol;
    url.host = browserUrl.host;
    return url.toString();
  } catch {
    // If URL parsing fails, keep the original URL
    return authUrl;
  }
}

/** Get the authorization URL for OIDC login */
export function getAuthorizationUrl(redirectUri: string, state: string, nonce: string): string {
  return toBrowserUrl(
    requireClient().authorizationUrl({ redirect_uri: redirectUri, scope: SCOPE, state, nonce })
  );
}

/** Extract tokens and user info from a token response */
async function toAuthResult(client: Client, tokenSet: TokenSet): Promise<AuthResult> {
  const { access_token: accessToken, refresh_token: refreshToken } = tokenSet;
  if (!accessToken || !refreshToken) {
    throw new Error('Access token or refresh token not provided by OIDC provider');
  }

  const claims = tokenSet.claims();
  // If email is not in ID token, fetch from userinfo endpoint
  const email = claims.email || (await client.userinfo(accessToken)).email;
  if (!email) {
    throw new Error('Email not provided by OIDC provider');
  }

  return { accessToken, refreshToken, user: { sub: claims.sub, email, name: claims.name } };
}

/** Exchange an authorization code for tokens */
export async function handleCallback(
  redirectUri: string,
  callbackUrl: URL,
  expectedState: string,
  expectedNonce: string
): Promise<AuthResult> {
  const client = requireClient();
  const params = client.callbackParams(callbackUrl.toString());
  const tokenSet = await client.callback(redirectUri, params, {
    state: expectedState,
    nonce: expectedNonce,
  });
  return toAuthResult(client, tokenSet);
}

/** Authenticate with username/password via Keycloak's Direct Access Grant */
export async function passwordGrant(username: string, password: string): Promise<AuthResult> {
  const client = requireClient();
  const tokenSet = await client.grant({ grant_type: 'password', username, password, scope: SCOPE });
  return toAuthResult(client, tokenSet);
}

/** Get Keycloak's reason from a failed passwordGrant, if it gave one */
export function getGrantError(error: unknown): string | undefined {
  return (error as { error_description?: string }).error_description;
}

/** Verify an access token with Keycloak's public keys and return its user */
export async function verifyAccessToken(token: string): Promise<TokenUser> {
  if (!jwks) {
    throw new Error('JWKS not initialized');
  }

  const { payload } = await jwtVerify(token, jwks, { issuer: env.oidc.issuerUrl });
  return {
    sub: payload.sub as string,
    email: payload.email as string,
    name: payload.name as string | undefined,
  };
}

/** Get new tokens with a refresh token, or null if it is not accepted */
export async function refreshAccessToken(refreshToken: string): Promise<AuthTokens | null> {
  if (!oidcClient) return null;

  try {
    const tokenSet = await oidcClient.refresh(refreshToken);
    if (!tokenSet.access_token) return null;

    return {
      accessToken: tokenSet.access_token,
      refreshToken: tokenSet.refresh_token || refreshToken,
    };
  } catch (error) {
    console.error('Token refresh failed:', error);
    return null;
  }
}

/** Generate a random state/nonce for OIDC flow */
export function generateOIDCState(): string {
  return generators.state();
}
