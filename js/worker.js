/** Crops both images and works out the assignment, away from the page. */

import { assign, scaleProximity } from './core/assign.js';
import { cropAndResize } from './core/crop.js';

const REPORT_EVERY_MS = 80;

self.onmessage = async ({ data: job }) => {
  try {
    const response = await fetch(new URL('./core/engine.wasm', import.meta.url));
    if (!response.ok) throw new Error(`engine.wasm: ${response.status}`);
    const module = await WebAssembly.compile(await response.arrayBuffer());

    const { side, method } = job;
    const source = cropAndResize(job.source.image, job.source.crop, side);
    const target = cropAndResize(job.target.image, job.target.crop, side);
    const proximity = scaleProximity(job.proximity, side);
    self.postMessage({ type: 'start', source });

    let reported = 0;
    const assignment = assign(
      module,
      { source, target, side, proximity, method },
      (progress, read) => {
        const now = performance.now();
        if (now - reported < REPORT_EVERY_MS) return;
        reported = now;
        const soFar = read();
        self.postMessage({ type: 'progress', progress, assignment: soFar }, [soFar.buffer]);
      },
    );
    self.postMessage({ type: 'done', assignment }, [assignment.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', message: String(error?.message ?? error) });
  }
};
