import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { fallbackView, geolocationErrorMessage, pinPosition } from '../src/lib/position.ts';

// Node has no Geolocation API: a stand-in with the same codes
class FakePositionError {
  readonly PERMISSION_DENIED = 1;
  readonly POSITION_UNAVAILABLE = 2;
  readonly TIMEOUT = 3;
  readonly code: number;
  constructor(code: number) {
    this.code = code;
  }
}

before(() => {
  Object.assign(globalThis, { GeolocationPositionError: FakePositionError });
});

const SAPPORO = { lat: 43.0687, lng: 141.3508 };
const OTARU = { lat: 43.1907, lng: 140.9947 };
/** A pin from before encryption without coordinates */
const NOWHERE = { lat: 0, lng: 0 };

describe('geolocationErrorMessage', () => {
  it('tells denied, unavailable and timed out apart', () => {
    assert.equal(
      geolocationErrorMessage(new FakePositionError(1)),
      '位置情報の使用が許可されていません'
    );
    assert.equal(geolocationErrorMessage(new FakePositionError(2)), '位置情報が利用できません');
    assert.equal(
      geolocationErrorMessage(new FakePositionError(3)),
      '位置情報の取得がタイムアウトしました'
    );
    assert.equal(geolocationErrorMessage(new Error('unsupported')), '位置情報の取得に失敗しました');
  });

  it('works in a browser without GeolocationPositionError', () => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'GeolocationPositionError');
    Reflect.deleteProperty(globalThis, 'GeolocationPositionError');
    try {
      assert.equal(geolocationErrorMessage({ code: 1 }), '位置情報の取得に失敗しました');
    } finally {
      if (saved) Object.defineProperty(globalThis, 'GeolocationPositionError', saved);
    }
  });
});

describe('fallbackView', () => {
  it('shows the pins that have coordinates, and says so', () => {
    const view = fallbackView(new FakePositionError(1), [SAPPORO, NOWHERE, OTARU], '案件');
    assert.deepEqual(view.positions, [SAPPORO, OTARU]);
    assert.match(view.notice, /^位置情報の使用が許可されていません。/);
    assert.match(view.notice, /登録済みの案件/);
  });

  it('warns that the map is not where the user is when there is no pin to show', () => {
    const view = fallbackView(new FakePositionError(3), [NOWHERE], '訪問先');
    assert.deepEqual(view.positions, []);
    assert.match(view.notice, /^位置情報の取得がタイムアウトしました。/);
    assert.match(view.notice, /現在地ではありません/);
  });
});

describe('pinPosition', () => {
  it('is the coordinates of the pin, which navigation uses instead of the address', () => {
    assert.deepEqual(pinPosition({ address: '札幌市中央区北2条西4丁目', ...SAPPORO }), SAPPORO);
  });

  it('is null for a pin without coordinates, which navigation finds by its address', () => {
    assert.equal(pinPosition({ address: '札幌市中央区北2条西4丁目', ...NOWHERE }), null);
  });

  it('keeps a position on the equator or the prime meridian', () => {
    assert.deepEqual(pinPosition({ lat: 0, lng: 32.5 }), { lat: 0, lng: 32.5 });
    assert.deepEqual(pinPosition({ lat: 51.4779, lng: 0 }), { lat: 51.4779, lng: 0 });
  });
});
