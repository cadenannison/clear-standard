import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOP2, SPEED2, SCENARIOS2, BEST2, RUN2, state2, moversFor, POOL } from '../src/lab2/timeline2.js';

test('loop closes and the centre beat sheet stays seamless', () => {
  assert.equal(LOOP2, 12);
  assert.deepEqual(state2(0), state2(LOOP2));
  assert.equal((SPEED2 * LOOP2) % 10, 0);
});

test('a dozen realistic scenarios, faster than version one', () => {
  assert.ok(SCENARIOS2.length >= 10);
  assert.ok(RUN2 < 1.2 && RUN2 >= 0.6);
  for (const s of SCENARIOS2) {
    assert.ok(s.label && s.result, s.id);
    assert.ok(['good', 'bad', 'neutral'].includes(s.tone), s.id);
    assert.ok(!/\bday\s*\d|\bdays?\s+(passed|later)/i.test(s.label + s.result), `no time-passing copy: ${s.id}`);
  }
  assert.equal(SCENARIOS2[BEST2].tone, 'good');
});

test('phases: intro, every scenario in order, best, outro', () => {
  assert.equal(state2(0.2).phase, 'intro');
  let last = -1;
  for (let t = 0.5; t < 0.5 + RUN2 * SCENARIOS2.length; t += 0.05) {
    const s = state2(t);
    assert.equal(s.phase, 'run');
    assert.ok(s.index === last || s.index === last + 1, `skipped at ${t}`);
    last = s.index;
  }
  assert.equal(last, SCENARIOS2.length - 1);
  assert.equal(state2(10.6).phase, 'best');
  assert.equal(state2(11.8).phase, 'outro');
});

test('counter is monotonic to 10,000 and the log only grows during runs', () => {
  let prev = -1;
  for (let t = 0; t <= 11.4; t += 0.01) {
    const s = state2(t);
    assert.ok(s.counter >= prev);
    prev = s.counter;
  }
  assert.equal(state2(10.6).counter, 10000);
  assert.equal(state2(0.6).done.length, 0);
  assert.equal(state2(0.5 + RUN2 * 3.5).done.length, 3);
});

test('every scenario sets several movers from the pool, at varied speeds', () => {
  for (let i = 0; i < SCENARIOS2.length; i++) {
    const m = moversFor(i);
    assert.ok(m.length >= 5, `scenario ${i} has ${m.length} movers`);
    for (const x of m) {
      assert.ok(POOL.includes(x.id), x.id);
      assert.ok(Math.abs(x.rev) >= 0.8, 'fast enough to blur');
      assert.ok(x.a > 1.2 && x.a < 2.8 && x.b > 0.9 && x.b < 2.1, 'stays on the slab, off the table');
    }
    assert.equal(new Set(m.map((x) => x.id)).size, m.length, 'no duplicates');
  }
  assert.deepEqual(moversFor(2), moversFor(2), 'deterministic');
});

test('every scenario has a short pop-up tag and a valid pop object and spot', async () => {
  const { POP_ITEMS, POP_SPOTS } = await import('../src/lab2/timeline2.js');
  for (const s of SCENARIOS2) {
    assert.ok(s.tag && s.tag.length <= 22, `tag for ${s.id}`);
    assert.ok(s.pop === null || POP_ITEMS.includes(s.pop), `pop for ${s.id}`);
    assert.ok(Number.isInteger(s.spot) && s.spot >= 0 && s.spot < POP_SPOTS.length, `spot for ${s.id}`);
  }
  // Pop spots sit outside the outer orbit lane so nothing collides with the swirl.
  for (const [x, z] of POP_SPOTS) assert.ok((x / 2.55) ** 2 + (z / 1.95) ** 2 > 1.25, `spot ${x},${z} too close to the swirl`);
});

test('loading loop: always swirling, no calm phases, seamless', async () => {
  const { LOADING_LOOP, LOADING_SPEED, loadingState } = await import('../src/lab2/timeline2.js');
  assert.ok(Math.abs(LOADING_LOOP - RUN2 * SCENARIOS2.length) < 1e-9);
  assert.ok(Math.abs(((LOADING_SPEED * LOADING_LOOP) % 10) - 0) < 1e-6 || Math.abs(((LOADING_SPEED * LOADING_LOOP) % 10) - 10) < 1e-6);
  assert.deepEqual(loadingState(0), loadingState(LOADING_LOOP));
  for (let t = 0; t < LOADING_LOOP; t += 0.05) assert.equal(loadingState(t).phase, 'run');
  assert.equal(loadingState(RUN2 * 3 + 0.1).index, 3);
});
