import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pinPosition } from '../src/lib/position.ts';

const SAPPORO = { lat: 43.0687, lng: 141.3508 };
/** A pin from before encryption without coordinates */
const NOWHERE = { lat: 0, lng: 0 };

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
