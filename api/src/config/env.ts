/**
 * Typed access to environment variables.
 * Other modules read settings from here instead of process.env.
 */
import 'dotenv/config';

export const env = {
  isProduction: process.env.NODE_ENV === 'production',
  port: parseInt(process.env.PORT || '3001', 10),
  /** Reverse proxies in front of the API, needed to tell clients apart by IP address */
  trustProxyHops: parseInt(process.env.TRUST_PROXY_HOPS || '0', 10),
  /** Modules with plugins (see plugin.ts) */
  pluginPaths: (process.env.PLUGIN_PATH || '').split(',').filter(Boolean),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',

  /** Administrators: they can always log in, and they invite the other members */
  adminEmails: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(email => email.trim().toLowerCase())
    .filter(Boolean),

  db: {
    host: process.env.DB_HOST || 'db',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'pindeli',
  },

  oidc: {
    enabled: process.env.OIDC_ENABLED === 'true',
    issuerUrl: process.env.OIDC_ISSUER_URL,
    clientId: process.env.OIDC_CLIENT_ID,
    clientSecret: process.env.OIDC_CLIENT_SECRET,
    callbackUrl: process.env.OIDC_CALLBACK_URL,
    /** Shown on the login button */
    providerName: process.env.OIDC_PROVIDER_NAME || 'Google',
  },
};
