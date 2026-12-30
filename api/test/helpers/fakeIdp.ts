/**
 * In-process stand-in for an OIDC provider that behaves like Google:
 * opaque access tokens, no refresh token, and PKCE checked at the token endpoint.
 */
import crypto from 'node:crypto';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, KeyLike, SignJWT } from 'jose';

export const CLIENT_ID = 'test-client';

type Claims = Record<string, unknown>;

export class FakeIdp {
  issuer = '';

  private privateKey!: KeyLike;
  private jwk!: Claims;
  private codes = new Map<string, { challenge: string; claims: Claims }>();
  private server = http.createServer((req, res) => {
    this.handle(req, res).catch(error => {
      res.writeHead(500).end(String(error));
    });
  });

  async start(): Promise<void> {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    this.privateKey = privateKey;
    this.jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    await new Promise<void>(resolve => this.server.listen(0, '127.0.0.1', resolve));
    const { port } = this.server.address() as AddressInfo;
    this.issuer = `http://127.0.0.1:${port}`;
  }

  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }

  /** Log a user in at the IdP: returns the query of the redirect back to the app */
  authorize(authUrl: string, username: string, extra: Claims = {}): string {
    const params = new URL(authUrl).searchParams;
    const code = crypto.randomUUID();
    this.codes.set(code, {
      challenge: params.get('code_challenge') ?? '',
      claims: {
        sub: `sub-${username}`,
        email: `${username}@example.com`,
        email_verified: true,
        name: `Name ${username}`,
        nonce: params.get('nonce'),
        ...extra,
      },
    });
    return new URLSearchParams({ state: params.get('state') ?? '', code }).toString();
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const json = (status: number, body: unknown): void => {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    };

    switch (req.url) {
      case '/.well-known/openid-configuration':
        return json(200, {
          issuer: this.issuer,
          authorization_endpoint: `${this.issuer}/auth`,
          token_endpoint: `${this.issuer}/token`,
          jwks_uri: `${this.issuer}/certs`,
        });
      case '/certs':
        return json(200, { keys: [this.jwk] });
      case '/token': {
        const params = new URLSearchParams(raw);
        const code = params.get('code') ?? '';
        const login = this.codes.get(code);
        this.codes.delete(code);
        const challenge = crypto
          .createHash('sha256')
          .update(params.get('code_verifier') ?? '')
          .digest('base64url');
        if (!login || login.challenge !== challenge) return json(400, { error: 'invalid_grant' });

        return json(200, {
          token_type: 'Bearer',
          expires_in: 3600,
          access_token: 'opaque-access-token',
          id_token: await this.sign(login.claims),
        });
      }
      default:
        return json(404, {});
    }
  }

  private sign(claims: Claims): Promise<string> {
    return new SignJWT({ iss: this.issuer, aud: CLIENT_ID, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(this.privateKey);
  }
}
