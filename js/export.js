/** Saves a result as a picture, a GIF or a video. */

import { GIFEncoder, applyPalette, quantize } from '../vendor/gifenc.js';
import { DURATION, STEPS_PER_SECOND, Sim } from './core/sim.js';
import { createRenderer } from './renderer.js';

const IMAGE_SIZE = 1024;

const GIF_SIZE = 400;
const GIF_STEPS_PER_FRAME = 10; // 84 frames
const GIF_FRAME_MS = 80; // twice real speed
const GIF_FIRST_MS = 700;
const GIF_LAST_MS = 2000;

const VIDEO_SIZE = 1024;
const VIDEO_BITS_PER_SECOND = 12_000_000;
const VIDEO_HOLD_START = 0.6 * STEPS_PER_SECOND;
const VIDEO_HOLD_END = 1.2 * STEPS_PER_SECOND;
const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.640028',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm',
];

/**
 * @typedef {{ source: Uint8ClampedArray, assignment: Uint32Array, side: number }} Result
 */

/** @returns {string | undefined} the first video type this browser records */
export function videoType() {
  if (!('MediaRecorder' in window)) return undefined;
  if (!HTMLCanvasElement.prototype.captureStream) return undefined;
  return VIDEO_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

/** @param {Result} result */
export async function makeImage(result) {
  return withRenderer(IMAGE_SIZE, result, async (renderer, sim) => {
    sim.finish();
    renderer.draw(sim.positions);
    const blob = await new Promise((done) => renderer.canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error('The browser could not encode the picture');
    return blob;
  });
}

/**
 * @param {Result} result
 * @param {(progress: number) => void} onProgress
 * @param {AbortSignal} signal
 */
export async function makeGif(result, onProgress, signal) {
  return withRenderer(GIF_SIZE, result, async (renderer, sim) => {
    const small = document.createElement('canvas');
    small.width = GIF_SIZE;
    small.height = GIF_SIZE;
    const context = small.getContext('2d', { willReadFrequently: true });

    // Every frame only ever holds the source's own colours, so one palette
    // serves them all. The last slot marks pixels that did not change.
    const rgba = new Uint8ClampedArray((result.source.length / 3) * 4);
    for (let i = 0, j = 0; i < result.source.length; i += 3, j += 4) {
      rgba.set(result.source.subarray(i, i + 3), j);
      rgba[j + 3] = 255;
    }
    const palette = quantize(rgba, 255);
    const same = palette.length;
    palette.push([0, 0, 0]);
    const colors = palette.slice(0, same);

    const gif = GIFEncoder();
    const frames = Math.ceil(DURATION / GIF_STEPS_PER_FRAME);
    let previous;
    for (let frame = 0; frame <= frames; frame++) {
      renderer.draw(sim.positions);
      context.drawImage(renderer.canvas, 0, 0);
      const { data } = context.getImageData(0, 0, GIF_SIZE, GIF_SIZE);
      const indexed = applyPalette(data, colors);
      const changes = indexed.slice();
      if (previous) {
        for (let i = 0; i < changes.length; i++) {
          if (indexed[i] === previous[i]) changes[i] = same;
        }
      }
      gif.writeFrame(changes, GIF_SIZE, GIF_SIZE, {
        palette: frame === 0 ? palette : undefined,
        transparent: frame > 0,
        transparentIndex: same,
        dispose: 1,
        delay: frame === 0 ? GIF_FIRST_MS : frame === frames ? GIF_LAST_MS : GIF_FRAME_MS,
      });
      previous = indexed;

      for (let n = 0; n < GIF_STEPS_PER_FRAME; n++) sim.step();
      onProgress(frame / frames);
      await nextTask();
      signal.throwIfAborted();
    }
    gif.finish();
    return new Blob([gif.bytes()], { type: 'image/gif' });
  });
}

/**
 * Records in real time, so it takes as long as the animation does.
 * @param {Result} result
 * @param {(progress: number) => void} onProgress
 * @param {AbortSignal} signal
 */
export async function makeVideo(result, onProgress, signal) {
  const type = videoType();
  if (!type) throw new Error('This browser cannot record video');

  return withRenderer(VIDEO_SIZE, result, async (renderer, sim) => {
    renderer.draw(sim.positions);
    const stream = renderer.canvas.captureStream(STEPS_PER_SECOND);
    const recorder = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    });
    const chunks = [];
    recorder.ondataavailable = ({ data }) => data.size && chunks.push(data);
    const stopped = new Promise((done, fail) => {
      recorder.onstop = done;
      recorder.onerror = ({ error }) => fail(error ?? new Error('Recording failed'));
    });
    stopped.catch(() => {}); // reported below; may settle before it is awaited

    // A hidden tab stops drawing, so stop the recording along with it.
    const onVisibility = () => {
      if (recorder.state === 'inactive') return;
      if (document.hidden) recorder.pause();
      else recorder.resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    recorder.start(1000);

    try {
      const total = VIDEO_HOLD_START + DURATION + VIDEO_HOLD_END;
      let played = 0;
      let last = performance.now();
      let owed = 0; // steps not taken yet; screens can refresh faster than 60 Hz
      while (played < total && recorder.state !== 'inactive') {
        const now = await nextFrame();
        signal.throwIfAborted();
        // Slow devices record in slow motion instead of dropping the action.
        owed = Math.min(4, owed + (Math.max(0, now - last) / 1000) * STEPS_PER_SECOND);
        last = now;
        if (owed < 1) continue;
        for (; owed >= 1; owed--) {
          if (played > VIDEO_HOLD_START) sim.step();
          played++;
        }
        renderer.draw(sim.positions);
        onProgress(Math.min(1, played / total));
      }
    } finally {
      document.removeEventListener('visibilitychange', onVisibility);
      if (recorder.state !== 'inactive') recorder.stop();
      stream.getTracks().forEach((track) => track.stop());
    }
    await stopped;
    return new Blob(chunks, { type: type.split(';')[0] });
  });
}

export function download(blob, name) {
  const extension = { 'image/png': 'png', 'image/gif': 'gif', 'video/mp4': 'mp4' };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name}.${extension[blob.type] ?? 'webm'}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

async function withRenderer(size, { source, assignment, side }, use) {
  const renderer = createRenderer(document.createElement('canvas'), size);
  try {
    renderer.setPixels(source, side);
    return await use(renderer, new Sim(assignment, side));
  } finally {
    renderer.dispose();
  }
}

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));
const nextTask = () => new Promise((done) => setTimeout(done));
