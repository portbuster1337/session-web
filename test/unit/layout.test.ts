// Photos and videos on screen: fitted to the screen, all of a message's in a mosaic, zooming in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampPan, fitSize, mosaic, zoomAt } from '../../src/ui/layout';

test('fitted to the screen: as large as fits, proportions kept, smaller or larger', () => {
  assert.deepEqual(fitSize({ w: 4000, h: 3000 }, { w: 1280, h: 720 }), { w: 960, h: 720 }, 'a large photo is made smaller');
  assert.deepEqual(fitSize({ w: 320, h: 240 }, { w: 1280, h: 720 }), { w: 960, h: 720 }, 'a small one larger, to fill the screen');
  assert.deepEqual(fitSize({ w: 300, h: 1200 }, { w: 1280, h: 720 }), { w: 180, h: 720 }, 'a tall one: the whole height');
  assert.deepEqual(fitSize({ w: 1600, h: 400 }, { w: 390, h: 700 }), { w: 390, h: 98 }, 'a wide one on a phone: the whole width');
  assert.deepEqual(fitSize({ w: 0, h: 0 }, { w: 1280, h: 720 }), { w: 0, h: 0 }, 'not loaded yet');
  assert.deepEqual(fitSize({ w: 10, h: 10 }, { w: 0, h: 0 }), { w: 0, h: 0 });
  for (const [w, h] of [
    [1, 5000],
    [5000, 1],
    [1919, 1081],
  ]) {
    const s = fitSize({ w, h }, { w: 1000, h: 800 });
    assert.ok(s.w <= 1000 && s.h <= 800 && (s.w === 1000 || s.h === 800), `${w}x${h}: ${s.w}x${s.h}`);
  }
});

test('a message shows all its photos and videos: rows of one, two or three', () => {
  const rows = (n: number) => {
    const out: Array<number> = [];
    let left = 0;
    for (const span of mosaic(n)) {
      if (left === 0) out.push(0);
      out[out.length - 1]++;
      left = (left + span) % 6;
    }
    return out;
  };
  assert.deepEqual(mosaic(0), []);
  assert.deepEqual(mosaic(1), [6]);
  assert.deepEqual(mosaic(2), [3, 3]);
  assert.deepEqual(mosaic(3), [6, 3, 3], 'one wide, then two');
  assert.deepEqual(rows(3), [1, 2]);
  assert.deepEqual(mosaic(4), [3, 3, 3, 3], 'two by two');
  assert.deepEqual(rows(5), [2, 3]);
  assert.deepEqual(rows(6), [3, 3]);
  assert.deepEqual(rows(7), [1, 3, 3]);
  assert.deepEqual(rows(10), [1, 3, 3, 3]);
  for (let n = 1; n <= 32; n++) {
    const spans = mosaic(n);
    assert.equal(spans.length, n, `all ${n} are shown`);
    assert.equal(spans.reduce((a, b) => a + b, 0) % 6, 0, `${n}: full rows`);
  }
});

test('zooming in keeps the point under the pointer, and the picture is moved only as far as it covers', () => {
  const shown = { w: 960, h: 720 };
  const z = zoomAt({ w: 4000, h: 3000 }, shown, { x: 480, y: 360 });
  assert.equal(z.scale, 4000 / 960, 'its own size, when that is more than twice');
  assert.equal(Math.abs(z.x) + Math.abs(z.y), 0, 'the middle stays in the middle');
  const corner = zoomAt({ w: 320, h: 240 }, shown, { x: 0, y: 0 });
  assert.equal(corner.scale, 2, 'at least twice');
  // the top left corner stays put: moved by half the zoomed size
  assert.deepEqual({ x: corner.x, y: corner.y }, { x: 480, y: 360 });
  assert.equal(zoomAt({ w: 40000, h: 30000 }, shown, { x: 0, y: 0 }).scale, 8, 'at most 8 times');
  const box = { w: 1280, h: 720 };
  assert.deepEqual(clampPan({ x: 10_000, y: -10_000 }, shown, 2, box), { x: (1920 - 1280) / 2, y: -(1440 - 720) / 2 });
  assert.deepEqual(clampPan({ x: 50, y: 50 }, { w: 300, h: 200 }, 2, box), { x: 0, y: 0 }, 'smaller than the screen: not moved');
});
