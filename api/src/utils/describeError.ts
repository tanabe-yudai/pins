/**
 * What is safe to write to the log about an error from outside the app.
 *
 * Errors from libraries can carry the request or the response that failed: with openid-client,
 * the login checks, the authorization code and the ID token. So only the name, the message and
 * the code are logged, never the error object itself.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;

  // An OAuth error response: its description is free text from the IdP, so keep the error type
  if ('error' in error && typeof error.error === 'string') return `${error.name}: ${error.error}`;

  const code = 'code' in error && typeof error.code === 'string' ? ` [${error.code}]` : '';
  // The messages of a state or nonce mismatch contain both values
  const message = error.message.replace(/^((?:state|nonce) mismatch)\b[\s\S]*$/, '$1');
  return `${error.name}: ${message}${code}`;
}
