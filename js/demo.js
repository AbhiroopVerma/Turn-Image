/**
 * The finished run that ships with the site: The Starry Night turned into a
 * cat. Built by scripts/build-demo.mjs.
 */

const SIDE = 128;

/** @returns {Promise<import('./export.js').Result & { sourceName: string, targetName: string }>} */
export async function loadDemo() {
  const response = await fetch(new URL('../assets/demo.bin', import.meta.url));
  if (!response.ok) throw new Error(`demo.bin: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const count = SIDE * SIDE;
  return {
    side: SIDE,
    assignment: Uint32Array.from(new Uint16Array(buffer, 0, count)),
    source: new Uint8ClampedArray(buffer, count * 2, count * 3),
    sourceName: 'starry-night',
    targetName: 'cat',
  };
}
