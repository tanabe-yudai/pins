import assert from 'node:assert/strict';
import { afterEach, before, describe, it, mock } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import axios, { AxiosError, AxiosResponse } from 'axios';
import { ApiResponse, TestClient } from './helpers/client';
import { setupApp } from './helpers/setup';

const upstreamError = (status: number): AxiosError =>
  new AxiosError('upstream', undefined, undefined, undefined, { status } as AxiosResponse);

describe('geocode API', () => {
  const ctx = setupApp();
  let client: TestClient;

  before(async () => {
    client = await ctx.login();
  });

  afterEach(() => mock.restoreAll());

  // The endpoint allows one request per second
  const geocode = async (address?: string): Promise<ApiResponse> => {
    await sleep(1050);
    return client.request('POST', '/geocode', { address });
  };

  it('returns the first match', async () => {
    const get = mock.method(axios, 'get', async () => ({
      data: [{ lat: '35.1', lon: '139.2', display_name: '東京' }],
    }));
    const res = await geocode(' 東京 ');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { lat: 35.1, lng: 139.2, displayName: '東京' });
    const [, options] = get.mock.calls[0].arguments as unknown as [string, { params: object }];
    assert.deepEqual(options.params, { q: '東京', format: 'json', limit: 1 });
  });

  it('limits requests to one per second', async () => {
    mock.method(axios, 'get', async () => ({ data: [] }));
    await geocode('東京');
    const res = await client.request('POST', '/geocode', { address: '東京' });
    assert.equal(res.status, 429);
  });

  it('requires an address', async () => {
    const res = await geocode();
    assert.equal(res.status, 400);
    assert.equal(res.body.error, '住所は必須です');
  });

  it('maps upstream results to API errors', async () => {
    const cases: [() => Promise<unknown>, number, string][] = [
      [async () => ({ data: [] }), 404, '住所が見つかりません'],
      [
        () => Promise.reject(upstreamError(503)),
        503,
        'ジオコーディングサービスが一時的に利用できません。しばらく待ってから再試行してください',
      ],
      [
        () => Promise.reject(upstreamError(429)),
        429,
        'リクエストが多すぎます。1秒以上待ってから再試行してください',
      ],
      [() => Promise.reject(new Error('boom')), 500, 'ジオコーディングに失敗しました'],
    ];
    for (const [implementation, status, message] of cases) {
      mock.method(axios, 'get', implementation);
      const res = await geocode('東京');
      assert.equal(res.status, status);
      assert.equal(res.body.error, message);
      mock.restoreAll();
    }
  });
});
