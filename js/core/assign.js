/**
 * Runs the assignment engine. The algorithm itself is in engine/src/lib.rs,
 * ported from obamify by Spu7Nix (MIT): https://github.com/Spu7Nix/obamify
 *
 * Images are RGB triples, row by row, `side` x `side`. An assignment is a
 * list with one entry per target position: the index of the source pixel that
 * ends up there.
 */

const SWAPS_PER_PIXEL = 128;
const EXACT_STEPS_PER_REPORT = 100;

/**
 * The proximity slider means the same thing at every resolution, so the value
 * is rescaled from its reference grid of 128 x 128.
 */
export function scaleProximity(proximity, side) {
  return Math.trunc(proximity / (side / 128));
}

/**
 * @param {WebAssembly.Module} module compiled js/core/engine.wasm
 * @param {{
 *   source: Uint8ClampedArray, target: Uint8ClampedArray, side: number,
 *   proximity: number, method: 'fast' | 'exact',
 * }} job
 * @param {(progress: number, read: () => Uint32Array) => void} [onProgress]
 *   Called after each round. `read` copies out the assignment so far.
 * @returns {Uint32Array}
 */
export function assign(module, job, onProgress = () => {}) {
  const engine = new WebAssembly.Instance(module).exports;
  const { source, target, side, proximity, method } = job;
  const count = side * side;

  new Uint8Array(engine.memory.buffer, engine.source_ptr(), count * 3).set(source);
  new Uint8Array(engine.memory.buffer, engine.target_ptr(), count * 3).set(target);
  engine.prepare(side, proximity);

  const read = () => {
    if (method === 'exact') engine.write_exact();
    else engine.write_fast();
    return new Uint32Array(
      engine.memory.buffer, engine.assignment_ptr(), count,
    ).slice();
  };

  if (method === 'exact') {
    engine.exact_prepare();
    for (let root = 0; root < count; root++) {
      engine.exact_step(root);
      if (root % EXACT_STEPS_PER_REPORT === 0) onProgress(root / count, read);
    }
    return read();
  }

  // The search radius starts at the full image and shrinks by 1% per round
  // until hardly any swap helps.
  let radius = side;
  for (;;) {
    const swaps = engine.fast_round(radius, SWAPS_PER_PIXEL * count);
    if (radius < 4 && swaps < 10) return read();
    onProgress(1 - radius / side, read);
    radius = Math.trunc(Math.max(radius * 0.99, 2));
  }
}
