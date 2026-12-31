/**
 * OIDC (OpenID Connect) client
 * Uses only standard features (discovery, authorization code flow with PKCE),
 * so the IdP can be changed with the OIDC_* environment variables alone.
 */
import { Issuer, Client, generators, TokenSet } from 'openid-client';
import { env } from '../config/env';
import { IdpUser } from '../types';
import { describeError } from '../utils/describeError';

const SCOPE = 'openid email profile';

/** Values that tie a callback to the login that started it */
export interface LoginChecks {
  state: string;
  nonce: string;
  codeVerifier: string;
}

let clientPromise: Promise<Client> | null = null;

/** Check if OIDC is enabled and configured */
export function isOIDCEnabled(): boolean {
  const { enabled, issuerUrl, clientId, clientSecret, callbackUrl } = env.oidc;
  return enabled && Boolean(issuerUrl && clientId && clientSecret && callbackUrl);
}

async function discoverClient(): Promise<Client> {
  const { issuerUrl, clientId, clientSecret, callbackUrl } = env.oidc;
  if (!isOIDCEnabled() || !issuerUrl || !clientId || !callbackUrl) {
    throw new Error('OIDC is not configured');
  }

  const issuer = await Issuer.discover(issuerUrl);
  return new issuer.Client({
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uris: [callbackUrl],
    response_types: ['code'],
  });
}

/** Get the client; after a failed discovery, the next call tries again */
function getClient(): Promise<Client> {
  clientPromise ??= discoverClient().catch(error => {
    clientPromise = null;
    throw error;
  });
  return clientPromise;
}

/** Connect to the IdP at startup, so that wrong settings show up in the log */
export async function initializeOIDC(): Promise<void> {
  if (!env.oidc.enabled) {
    console.log('OIDC authentication is disabled');
    return;
  }
  if (!isOIDCEnabled()) {
    console.warn('OIDC configuration incomplete, disabling OIDC authentication');
    return;
  }
  if (env.adminEmails.length === 0) {
    console.warn('ADMIN_EMAILS is empty, so nobody can invite members without a plugin');
  }

  try {
    await getClient();
    console.log(`OIDC initialized with issuer: ${env.oidc.issuerUrl}`);
  } catch (error) {
    console.error('OIDC discovery failed, retrying at the next login:', describeError(error));
  }
}

/** Start a login: the IdP's URL, and the checks to keep until the callback */
export async function startLogin(): Promise<{ url: string; checks: LoginChecks }> {
  const client = await getClient();
  const checks = {
    state: generators.state(),
    nonce: generators.nonce(),
    codeVerifier: generators.codeVerifier(),
  };
  const url = client.authorizationUrl({
    scope: SCOPE,
    state: checks.state,
    nonce: checks.nonce,
    code_challenge: generators.codeChallenge(checks.codeVerifier),
    code_challenge_method: 'S256',
    // Without this, a user who picked the wrong account cannot switch to another
    prompt: 'select_account',
  });
  return { url, checks };
}

/** Read the user from the ID token, or from the userinfo endpoint if it has no email */
async function toIdpUser(client: Client, tokenSet: TokenSet): Promise<IdpUser> {
  const claims = tokenSet.claims();
  const profile = claims.email || !tokenSet.access_token ? claims : await client.userinfo(tokenSet);
  if (!profile.email) {
    throw new Error('Email not provided by OIDC provider');
  }

  return {
    sub: claims.sub,
    email: profile.email,
    emailVerified: profile.email_verified === true,
    name: profile.name ?? claims.name,
  };
}

/** Finish a login: exchange the authorization code and validate the ID token */
export async function finishLogin(
  callbackUrl: string,
  checks: LoginChecks
): Promise<{ issuer: string; idpUser: IdpUser }> {
  const client = await getClient();
  const tokenSet = await client.callback(env.oidc.callbackUrl, client.callbackParams(callbackUrl), {
    state: checks.state,
    nonce: checks.nonce,
    code_verifier: checks.codeVerifier,
    response_type: 'code',
  });
  return { issuer: tokenSet.claims().iss, idpUser: await toIdpUser(client, tokenSet) };
}
