/**
 * Rebuilds assets/demo.bin, the finished run that plays when the page opens:
 * 128 x 128 assignments (uint16, little-endian), then the source's RGB bytes.
 *
 * Needs Playwright with Chromium. Serve the site, then:
 *   node scripts/build-demo.mjs http://localhost:8000
 */
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const site = process.argv[2] ?? 'http://localhost:8000';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(site);
const bytes = await page.evaluate(async () => {
  const { loadAddress } = await import('/js/images.js');
  const read = async (name) => {
    const { canvas } = await loadAddress(`/assets/samples/${name}.jpg`, name);
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
    return { image: { width, height, data }, crop: { x: 0, y: 0, scale: 1 } };
  };
  const job = {
    source: await read('starry-night'),
    target: await read('cat'),
    side: 128,
    proximity: 13,
    method: 'fast',
  };
  const worker = new Worker('/js/worker.js', { type: 'module' });
  return new Promise((done, fail) => {
    let source;
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.type === 'start') source = data.source;
      if (data.type === 'error') fail(new Error(data.message));
      if (data.type === 'done') {
        const assignment = new Uint8Array(Uint16Array.from(data.assignment).buffer);
        done([...assignment, ...source]);
      }
    };
    worker.postMessage(job);
  });
});
await browser.close();
await writeFile(new URL('../assets/demo.bin', import.meta.url), Uint8Array.from(bytes));
console.log(`assets/demo.bin: ${bytes.length} bytes`);
