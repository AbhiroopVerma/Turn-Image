import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { assign, scaleProximity } from '../js/core/assign.js';
import { COLOR_WEIGHT, totalCost } from '../js/core/cost.js';
import { cropAndResize, cropRect } from '../js/core/crop.js';
import { DURATION, SPACE, Sim } from '../js/core/sim.js';

const wasm = new URL('../js/core/engine.wasm', import.meta.url);
const module = await WebAssembly.compile(await readFile(wasm));

/** A repeatable noisy image, so results do not depend on test order. */
function noise(side, seed) {
  let state = seed;
  return Uint8ClampedArray.from({ length: side * side * 3 }, () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state >>> 24;
  });
}

function assertUsesEveryPixelOnce(assignment, count) {
  assert.equal(assignment.length, count);
  assert.equal(new Set(assignment).size, count);
  assert.ok(assignment.every((pixel) => pixel < count));
}

const identity = (count) => Uint32Array.from({ length: count }, (_, i) => i);

for (const method of ['fast', 'exact']) {
  test(`${method}: uses every pixel exactly once and lowers the cost`, () => {
    const job = { source: noise(24, 1), target: noise(24, 2), side: 24, proximity: 5, method };
    const assignment = assign(module, job);
    assertUsesEveryPixelOnce(assignment, 576);
    assert.ok(totalCost(job, assignment) < totalCost(job, identity(576)) * 0.8);
  });

  test(`${method}: leaves an image alone when both are the same`, () => {
    const image = noise(16, 3);
    const job = { source: image, target: image, side: 16, proximity: 13, method };
    assert.deepEqual(assign(module, job), identity(256));
  });

  test(`${method}: gives the same answer every time`, () => {
    const job = { source: noise(16, 4), target: noise(16, 5), side: 16, proximity: 2, method };
    assert.deepEqual(assign(module, job), assign(module, job));
  });
}

test('exact: finds the true optimum, checked against every possible answer', () => {
  const permutations = (items) =>
    items.length < 2
      ? [items]
      : items.flatMap((item, i) =>
          permutations(items.toSpliced(i, 1)).map((rest) => [item, ...rest]));
  // A 3 x 3 image has 362,880 possible answers: few enough to try them all.
  const all = permutations([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (let seed = 10; seed < 13; seed++) {
    const job = { source: noise(3, seed), target: noise(3, seed + 50), side: 3, proximity: 40, method: 'exact' };
    let least = Infinity;
    for (const candidate of all) least = Math.min(least, totalCost(job, candidate));
    assert.equal(totalCost(job, assign(module, job)), least);
  }
});

// Pure noise is the hardest case for random swaps; photos land within a few percent.
test('exact is at least as good as fast, and fast is not far off', () => {
  const job = { source: noise(24, 6), target: noise(24, 7), side: 24, proximity: 5 };
  const exact = totalCost(job, assign(module, { ...job, method: 'exact' }));
  const fast = totalCost(job, assign(module, { ...job, method: 'fast' }));
  assert.ok(exact <= fast);
  assert.ok(fast < exact * 1.5, `fast ${fast}, exact ${exact}`);
});

test('high proximity keeps pixels nearer to home', () => {
  const travel = (assignment) =>
    assignment.reduce((sum, from, to) =>
      sum + Math.hypot((from % 24) - (to % 24), Math.floor(from / 24) - Math.floor(to / 24)), 0);
  const job = { source: noise(24, 8), target: noise(24, 9), side: 24, method: 'fast' };
  const near = travel(assign(module, { ...job, proximity: 200 }));
  const far = travel(assign(module, { ...job, proximity: 0 }));
  assert.ok(near < far / 3);
});

test('handles the largest grid without overflowing', () => {
  const side = 256;
  const job = { source: noise(side, 1), target: noise(side, 2), side, proximity: 50 };
  const engine = new WebAssembly.Instance(module).exports;
  new Uint8Array(engine.memory.buffer, engine.source_ptr(), side * side * 3).set(job.source);
  new Uint8Array(engine.memory.buffer, engine.target_ptr(), side * side * 3).set(job.target);
  engine.prepare(side, job.proximity);
  engine.fast_round(side, 1_000_000);
  engine.write_fast();
  const answer = new Uint32Array(engine.memory.buffer, engine.assignment_ptr(), side * side).slice();
  assertUsesEveryPixelOnce(answer, side * side);
  assert.ok(totalCost(job, answer) < totalCost(job, identity(side * side)));
});

test('proximity is rescaled from the 128 grid, as in obamify', () => {
  assert.equal(scaleProximity(13, 128), 13);
  assert.equal(scaleProximity(13, 64), 26);
  assert.equal(scaleProximity(13, 256), 6);
  assert.equal(COLOR_WEIGHT, 255);
});

test('crop picks the largest centred square, and zooms inside the image', () => {
  assert.deepEqual(cropRect(300, 200, { x: 0, y: 0, scale: 1 }), { x: 50, y: 0, side: 200 });
  assert.deepEqual(cropRect(300, 200, { x: 1, y: 1, scale: 2 }), { x: 200, y: 100, side: 100 });
  assert.deepEqual(cropRect(1, 1, { x: 0, y: 0, scale: 5 }), { x: 0, y: 0, side: 1 });
});

test('resize keeps flat colours flat, up and down', () => {
  const flat = { width: 90, height: 70, data: new Uint8ClampedArray(90 * 70 * 4).fill(137) };
  for (const size of [8, 70, 128]) {
    const out = cropAndResize(flat, { x: 0, y: 0, scale: 1 }, size);
    assert.equal(out.length, size * size * 3);
    assert.ok(out.every((value) => value === 137));
  }
});

test('the animation starts at home, ends exactly in place, and stays on the canvas', () => {
  const side = 16;
  const assignment = identity(side * side).reverse();
  const sim = new Sim(assignment, side);
  const start = sim.positions.slice();
  while (!sim.done) {
    sim.step();
    assert.ok(sim.positions.every((at) => at > -SPACE * 0.05 && at < SPACE * 1.05));
  }
  assert.equal(sim.age, DURATION);
  assert.deepEqual(sim.positions, sim.goals);

  sim.reverse();
  while (!sim.done) sim.step();
  assert.deepEqual(sim.positions, start);
});

test('pixels that start in the same spot separate instead of breaking', () => {
  const sim = new Sim(identity(64), 8);
  sim.positions.fill(SPACE / 2);
  for (let i = 0; i < 120; i++) sim.step();
  assert.ok(sim.positions.every(Number.isFinite));
  assert.ok(new Set(sim.positions).size > 64);
});
