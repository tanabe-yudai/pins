import assert from 'node:assert/strict';
import { TestClient } from './client';

export const KEY_ID = Buffer.alloc(16, 1).toString('base64');

/** Text in the format that the browser sends. The API cannot tell it from real ciphertext */
export function fakeEncrypted(label: string): string {
  return `v1.${Buffer.from(label.padEnd(60)).toString('base64')}`;
}

/** Register a store key, which is needed before storing orders */
export async function registerKey(client: TestClient): Promise<void> {
  const res = await client.request('PUT', '/encryption', { key_id: KEY_ID });
  assert.equal(res.status, 200);
}
