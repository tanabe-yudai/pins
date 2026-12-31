/**
 * In-process stand-in for Keycloak: OIDC discovery, JWKS, token endpoint
 * and the small part of the Admin API that the password change flow uses.
 */
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, KeyLike, SignJWT } from 'jose';

export const REALM = 'test';
export const CLIENT_ID = 'test-client';

interface FakeUser {
  password: string;
  state: 'ready' | 'password-change-required' | 'disabled';
  requiredActions: string[];
}

export class FakeIdp {
  issuer = '';
  users = new Map<string, FakeUser>();

  private privateKey!: KeyLike;
  private jwk!: Record<string, unknown>;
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
    this.issuer = `http://127.0.0.1:${port}/realms/${REALM}`;
  }

  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }

  addUser(username: string, password: string, state: FakeUser['state'] = 'ready'): void {
    const requiredActions = state === 'password-change-required' ? ['UPDATE_PASSWORD'] : [];
    this.users.set(username, { password, state, requiredActions });
  }

  sign(
    username: string,
    extra: Record<string, unknown> = {},
    lifetimeSeconds = 300
  ): Promise<string> {
    return new SignJWT({ email: `${username}@example.com`, name: `Name ${username}`, ...extra })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(this.issuer)
      .setAudience(CLIENT_ID)
      .setSubject(`sub-${username}`)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + lifetimeSeconds)
      .sign(this.privateKey);
  }

  private async tokens(username: string, nonce?: string): Promise<object> {
    return {
      token_type: 'Bearer',
      expires_in: 300,
      access_token: await this.sign(username),
      refresh_token: `refresh:${username}`,
      id_token: await this.sign(username, nonce ? { nonce } : {}),
    };
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', this.issuer);
    let raw = '';
    for await (const chunk of req) raw += chunk;

    const json = (status: number, body: unknown): void => {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    };
    const oidc = `/realms/${REALM}/protocol/openid-connect`;

    if (url.pathname === `/realms/${REALM}/.well-known/openid-configuration`) {
      return json(200, {
        issuer: this.issuer,
        authorization_endpoint: `${this.issuer}/protocol/openid-connect/auth`,
        token_endpoint: `${this.issuer}/protocol/openid-connect/token`,
        jwks_uri: `${this.issuer}/protocol/openid-connect/certs`,
      });
    }
    if (url.pathname === `${oidc}/certs`) return json(200, { keys: [this.jwk] });
    if (url.pathname === `${oidc}/token`) return this.handleToken(new URLSearchParams(raw), json);
    if (url.pathname === '/realms/master/protocol/openid-connect/token') {
      return json(200, { access_token: 'admin-token' });
    }

    const admin = `/admin/realms/${REALM}/users`;
    if (url.pathname.startsWith(admin)) {
      if (req.headers.authorization !== 'Bearer admin-token') return json(401, {});
      if (req.method === 'GET') {
        const username = url.searchParams.get('username') ?? '';
        const user = this.users.get(username);
        return json(
          200,
          user ? [{ id: username, username, requiredActions: user.requiredActions }] : []
        );
      }
      const [username, action] = url.pathname.slice(admin.length + 1).split('/');
      const user = this.users.get(username);
      if (!user) return json(404, {});
      const body = JSON.parse(raw);
      if (action === 'reset-password') {
        user.password = body.value;
      } else {
        user.requiredActions = body.requiredActions;
        if (user.requiredActions.length === 0) user.state = 'ready';
      }
      res.writeHead(204).end();
      return;
    }
    json(404, {});
  }

  private async handleToken(
    params: URLSearchParams,
    json: (status: number, body: unknown) => void
  ): Promise<void> {
    const deny = (description: string): void =>
      json(400, { error: 'invalid_grant', error_description: description });

    switch (params.get('grant_type')) {
      case 'password': {
        const username = params.get('username') ?? '';
        const user = this.users.get(username);
        if (!user || user.password !== params.get('password')) {
          return deny('Invalid user credentials');
        }
        if (user.state === 'disabled') return deny('Account disabled');
        if (user.state === 'password-change-required') return deny('Account is not fully set up');
        return json(200, await this.tokens(username));
      }
      case 'refresh_token': {
        const [prefix, username] = (params.get('refresh_token') ?? '').split(':');
        if (prefix !== 'refresh') return deny('Invalid refresh token');
        return json(200, await this.tokens(username));
      }
      case 'authorization_code': {
        // Tests pass "<username>:<nonce>" as the code
        const [username, nonce] = (params.get('code') ?? '').split(':');
        return json(200, await this.tokens(username, nonce));
      }
      default:
        return json(400, { error: 'unsupported_grant_type' });
    }
  }
}
