/**
 * OIDC (OpenID Connect) Service
 * Supports Keycloak, Auth0, Google, Azure AD, etc.
 * Uses openid-client v5 for OIDC flow and jose for JWT verification
 */
import { Issuer, Client, generators } from 'openid-client';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';

let oidcClient: Client | null = null;
let oidcEnabled = false;
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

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
 * Initialize OIDC client from environment variables
 */
export async function initializeOIDC(): Promise<void> {
  const issuerUrl = process.env.OIDC_ISSUER_URL;
  const clientId = process.env.OIDC_CLIENT_ID;
  const clientSecret = process.env.OIDC_CLIENT_SECRET;
  const enabled = process.env.OIDC_ENABLED === 'true';

  if (!enabled) {
    console.log('OIDC authentication is disabled');
    oidcEnabled = false;
    return;
  }

  if (!issuerUrl || !clientId || !clientSecret) {
    console.warn('OIDC configuration incomplete, disabling OIDC authentication');
    oidcEnabled = false;
    return;
  }

  try {
    const discovered = await Issuer.discover(issuerUrl);
    const browserIssuerUrl = process.env.OIDC_BROWSER_ISSUER_URL;

    // In Docker environments, the internal issuer URL (keycloak:8080) differs
    // from the browser-accessible URL (localhost:8080). Keycloak embeds the
    // browser URL as the "iss" claim in tokens, so we must construct an Issuer
    // that expects the browser URL for token validation while using internal
    // endpoints for API-to-Keycloak communication.
    let issuer = discovered;
    if (browserIssuerUrl && browserIssuerUrl !== issuerUrl) {
      issuer = new Issuer({
        ...discovered.metadata,
        issuer: browserIssuerUrl,
      });
    }

    oidcClient = new issuer.Client({
      client_id: clientId,
      client_secret: clientSecret,
      response_types: ['code'],
    });

    // Initialize JWKS for JWT verification (uses internal URL for API-to-Keycloak)
    const jwksUri = `${issuerUrl}/protocol/openid-connect/certs`;
    jwks = createRemoteJWKSet(new URL(jwksUri));

    oidcEnabled = true;
    console.log(`OIDC initialized with issuer: ${issuerUrl}`);
  } catch (error) {
    console.error('Failed to initialize OIDC:', error);
    oidcEnabled = false;
  }
}

/**
 * Check if OIDC is enabled and configured
 */
export function isOIDCEnabled(): boolean {
  return oidcEnabled && oidcClient !== null;
}

/**
 * Get the authorization URL for OIDC login
 */
export function getAuthorizationUrl(
  redirectUri: string,
  state: string,
  nonce: string
): string {
  if (!oidcClient) {
    throw new Error('OIDC is not initialized');
  }

  let authUrl = oidcClient.authorizationUrl({
    redirect_uri: redirectUri,
    scope: 'openid email profile',
    state,
    nonce,
  });

  // Replace internal Docker hostname with browser-accessible hostname
  const browserIssuerUrl = process.env.OIDC_BROWSER_ISSUER_URL;
  const internalIssuerUrl = process.env.OIDC_ISSUER_URL;

  if (browserIssuerUrl && internalIssuerUrl) {
    authUrl = authUrl.replace(internalIssuerUrl, browserIssuerUrl);
  }

  return authUrl;
}

/**
 * Exchange authorization code for tokens and return full token set
 */
export async function handleCallback(
  redirectUri: string,
  callbackUrl: URL,
  expectedState: string,
  expectedNonce: string
): Promise<OIDCCallbackResult> {
  if (!oidcClient) {
    throw new Error('OIDC is not initialized');
  }

  const params = oidcClient.callbackParams(callbackUrl.toString());
  const tokenSet = await oidcClient.callback(redirectUri, params, {
    state: expectedState,
    nonce: expectedNonce,
  });

  const claims = tokenSet.claims();

  let email = claims.email as string | undefined;

  // If email is not in ID token, fetch from userinfo endpoint
  if (!email && tokenSet.access_token) {
    const userInfoResponse = await oidcClient.userinfo(tokenSet.access_token);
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
 * Verify a JWT access token using Keycloak's JWKS public keys
 */
export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  if (!jwks) {
    throw new Error('JWKS not initialized');
  }

  // Use browser issuer URL for validation (Keycloak embeds this in tokens)
  const browserIssuerUrl = process.env.OIDC_BROWSER_ISSUER_URL;
  const issuerUrl = browserIssuerUrl || process.env.OIDC_ISSUER_URL;

  const { payload } = await jwtVerify(token, jwks, {
    issuer: issuerUrl,
  });

  return payload;
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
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

/**
 * Generate a random state/nonce for OIDC flow
 */
export function generateOIDCState(): string {
  return generators.state();
}
