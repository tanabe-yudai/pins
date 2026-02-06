/**
 * OIDC (OpenID Connect) Service - Multi-tenant
 * Supports per-tenant Keycloak realms
 * Uses openid-client v5 for OIDC flow and jose for JWT verification
 */
import { Issuer, Client, generators } from 'openid-client';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';

// Per-realm caches
const oidcClients = new Map<string, Client>();
const jwksSets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

const oidcEnabled = process.env.OIDC_ENABLED === 'true';

export interface OIDCCallbackResult {
  accessToken: string;
  refreshToken: string;
  user: {
    sub: string;
    email: string;
    name?: string;
  };
}

/**
 * Get Keycloak base URL (internal, for API-to-Keycloak communication)
 */
function getKeycloakBaseUrl(): string {
  return (
    process.env.KEYCLOAK_BASE_URL ||
    process.env.OIDC_ISSUER_URL?.replace(/\/realms\/.*$/, '') ||
    'http://keycloak:8080'
  );
}

/**
 * Get browser-accessible Keycloak base URL
 */
function getKeycloakBrowserBaseUrl(): string {
  return (
    process.env.KEYCLOAK_BROWSER_BASE_URL ||
    process.env.OIDC_BROWSER_ISSUER_URL?.replace(/\/realms\/.*$/, '') ||
    'http://localhost:8080'
  );
}

/**
 * Get or create an OIDC client for a specific realm
 */
async function getOIDCClient(realm: string): Promise<Client> {
  const cached = oidcClients.get(realm);
  if (cached) return cached;

  const baseUrl = getKeycloakBaseUrl();
  const issuerUrl = `${baseUrl}/realms/${realm}`;
  const clientId = process.env.OIDC_CLIENT_ID || 'pindeli-app';
  const clientSecret = process.env.OIDC_CLIENT_SECRET;

  if (!clientSecret) {
    throw new Error('OIDC_CLIENT_SECRET is not configured');
  }

  const discovered = await Issuer.discover(issuerUrl);
  const client = new discovered.Client({
    client_id: clientId,
    client_secret: clientSecret,
    response_types: ['code'],
  });

  oidcClients.set(realm, client);
  return client;
}

/**
 * Get or create a JWKS verifier for a specific realm
 */
function getJWKS(realm: string): ReturnType<typeof createRemoteJWKSet> {
  const cached = jwksSets.get(realm);
  if (cached) return cached;

  const baseUrl = getKeycloakBaseUrl();
  const jwksUri = `${baseUrl}/realms/${realm}/protocol/openid-connect/certs`;
  const jwksSet = createRemoteJWKSet(new URL(jwksUri));

  jwksSets.set(realm, jwksSet);
  return jwksSet;
}

/**
 * Initialize OIDC for a specific realm (lazy - called on first request)
 */
export async function initializeOIDC(realm?: string): Promise<void> {
  if (!oidcEnabled) {
    console.log('OIDC authentication is disabled');
    return;
  }

  if (realm) {
    await getOIDCClient(realm);
    console.log(`OIDC initialized for realm: ${realm}`);
  } else {
    // Legacy: initialize with OIDC_ISSUER_URL
    const issuerUrl = process.env.OIDC_ISSUER_URL;
    if (issuerUrl) {
      const realmMatch = issuerUrl.match(/\/realms\/([^/]+)/);
      if (realmMatch) {
        await getOIDCClient(realmMatch[1]);
      }
    }
  }
}

/**
 * Check if OIDC is enabled
 */
export function isOIDCEnabled(): boolean {
  return oidcEnabled;
}

/**
 * Get the authorization URL for OIDC login
 */
export async function getAuthorizationUrl(
  realm: string,
  redirectUri: string,
  state: string,
  nonce: string
): Promise<string> {
  const client = await getOIDCClient(realm);

  let authUrl = client.authorizationUrl({
    redirect_uri: redirectUri,
    scope: 'openid email profile',
    state,
    nonce,
  });

  // Replace internal Docker hostname with browser-accessible hostname
  const internalBase = getKeycloakBaseUrl();
  const browserBase = getKeycloakBrowserBaseUrl();

  if (internalBase !== browserBase) {
    try {
      const authUrlObj = new URL(authUrl);
      const internalUrlObj = new URL(internalBase);
      const browserUrlObj = new URL(browserBase);

      if (authUrlObj.origin === internalUrlObj.origin) {
        authUrlObj.protocol = browserUrlObj.protocol;
        authUrlObj.host = browserUrlObj.host;
        authUrl = authUrlObj.toString();
      }
    } catch {
      // Fall back to original URL
    }
  }

  return authUrl;
}

/**
 * Exchange authorization code for tokens
 */
export async function handleCallback(
  realm: string,
  redirectUri: string,
  callbackUrl: URL,
  expectedState: string,
  expectedNonce: string
): Promise<OIDCCallbackResult> {
  const client = await getOIDCClient(realm);

  const params = client.callbackParams(callbackUrl.toString());
  const tokenSet = await client.callback(redirectUri, params, {
    state: expectedState,
    nonce: expectedNonce,
  });

  const claims = tokenSet.claims();

  let email = claims.email as string | undefined;
  if (!email && tokenSet.access_token) {
    const userInfoResponse = await client.userinfo(tokenSet.access_token);
    email = userInfoResponse.email as string;
  }

  if (!email) {
    throw new Error('Email not provided by OIDC provider');
  }

  if (!tokenSet.access_token || !tokenSet.refresh_token) {
    throw new Error('Access token or refresh token not provided by OIDC provider');
  }

  return {
    accessToken: tokenSet.access_token,
    refreshToken: tokenSet.refresh_token,
    user: {
      sub: claims.sub,
      email,
      name: claims.name as string | undefined,
    },
  };
}

/**
 * Verify a JWT access token using realm-specific JWKS
 */
export async function verifyAccessToken(
  token: string,
  realm?: string
): Promise<JWTPayload> {
  // Determine realm: from parameter, or from legacy OIDC_ISSUER_URL
  let resolvedRealm = realm;
  if (!resolvedRealm) {
    const issuerUrl = process.env.OIDC_ISSUER_URL;
    const realmMatch = issuerUrl?.match(/\/realms\/([^/]+)/);
    resolvedRealm = realmMatch?.[1];
  }

  if (!resolvedRealm) {
    throw new Error('Realm not specified and OIDC_ISSUER_URL not configured');
  }

  const jwksSet = getJWKS(resolvedRealm);
  const baseUrl = getKeycloakBaseUrl();
  const issuerUrl = `${baseUrl}/realms/${resolvedRealm}`;

  const { payload } = await jwtVerify(token, jwksSet, {
    issuer: issuerUrl,
  });

  return payload;
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(
  refreshToken: string,
  realm?: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
  let resolvedRealm = realm;
  if (!resolvedRealm) {
    const issuerUrl = process.env.OIDC_ISSUER_URL;
    const realmMatch = issuerUrl?.match(/\/realms\/([^/]+)/);
    resolvedRealm = realmMatch?.[1];
  }

  if (!resolvedRealm) return null;

  try {
    const client = await getOIDCClient(resolvedRealm);
    const tokenSet = await client.refresh(refreshToken);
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

/**
 * Authenticate with username/password via Direct Access Grant
 */
export async function passwordGrant(
  username: string,
  password: string,
  realm?: string
): Promise<OIDCCallbackResult> {
  let resolvedRealm = realm;
  if (!resolvedRealm) {
    const issuerUrl = process.env.OIDC_ISSUER_URL;
    const realmMatch = issuerUrl?.match(/\/realms\/([^/]+)/);
    resolvedRealm = realmMatch?.[1];
  }

  if (!resolvedRealm) {
    throw new Error('Realm not specified');
  }

  const client = await getOIDCClient(resolvedRealm);

  const tokenSet = await client.grant({
    grant_type: 'password',
    username,
    password,
    scope: 'openid email profile',
  });

  if (!tokenSet.access_token || !tokenSet.refresh_token) {
    throw new Error('Token not provided');
  }

  const claims = tokenSet.claims();
  let email = claims.email as string | undefined;

  if (!email && tokenSet.access_token) {
    const userInfoResponse = await client.userinfo(tokenSet.access_token);
    email = userInfoResponse.email as string;
  }

  if (!email) {
    throw new Error('Email not provided by OIDC provider');
  }

  return {
    accessToken: tokenSet.access_token,
    refreshToken: tokenSet.refresh_token,
    user: {
      sub: claims.sub,
      email,
      name: claims.name as string | undefined,
    },
  };
}

/**
 * Generate a random state/nonce for OIDC flow
 */
export function generateOIDCState(): string {
  return generators.state();
}

/**
 * Clear cached clients (for testing or realm reconfiguration)
 */
export function clearOIDCCache(): void {
  oidcClients.clear();
  jwksSets.clear();
}
