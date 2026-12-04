import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAB_LOOP, SPEED, SCENARIOS, BEST, labState } from '../src/lab/timeline.js';

test('loop closes: state at 0 equals state at LAB_LOOP', () => {
  assert.equal(LAB_LOOP, 12);
  assert.deepEqual(labState(0), labState(LAB_LOOP));
});

test('fast-forward speed keeps the hero beat sheet seamless', () => {
  assert.equal((SPEED * LAB_LOOP) % 10, 0);
});

test('eight scenarios run back to back', () => {
  assert.equal(SCENARIOS.length, 8);
  assert.equal(labState(0.7).phase, 'run');
  assert.equal(labState(0.7).index, 0);
  assert.equal(labState(10.1).index, 7);
  assert.equal(labState(0.3).phase, 'intro');
  assert.equal(labState(10.6).phase, 'best');
  assert.equal(labState(10.6).index, BEST);
  assert.equal(labState(11.7).phase, 'outro');
});

test('counter races to 10,000 and never goes backwards', () => {
  assert.equal(labState(0.2).counter, 0);
  let prev = -1;
  for (let t = 0; t <= 11.4; t += 0.01) {
    const c = labState(t).counter;
    assert.ok(c >= prev, `counter dropped at t=${t.toFixed(2)}`);
    prev = c;
  }
  assert.equal(labState(10.8).counter, 10000);
});

test('every scenario has copy and a valid best pick', () => {
  for (const s of SCENARIOS) {
    assert.ok(s.label.length > 0 && s.result.length > 0, s.id);
    assert.ok(['good', 'bad', 'neutral'].includes(s.tone), s.id);
  }
  assert.ok(BEST >= 0 && BEST < SCENARIOS.length);
  assert.equal(SCENARIOS[BEST].tone, 'good');
});

test('scenario numbers fall inside the counter band they are drawn from', () => {
  for (let i = 0; i < 8; i++) {
    const s = labState(0.6 + i * 1.2 + 0.6);
    assert.ok(s.scenarioNo >= 1 && s.scenarioNo <= 10000);
  }
});
