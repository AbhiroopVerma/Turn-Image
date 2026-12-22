/** Connects the page: the two wells, the worker, the stage and the dock. */

import { DURATION, STEPS_PER_SECOND, Sim } from './core/sim.js';
import { download, makeGif, makeImage, makeVideo, videoType } from './export.js';
import { makeLiquid } from './glass.js';
import { mainColors } from './palette.js';
import { Picker } from './picker.js';
import { createRenderer } from './renderer.js';

const $ = (selector) => document.querySelector(selector);
const root = document.documentElement;

const STAGE_SIZE = matchMedia('(max-width: 700px), (pointer: coarse)').matches ? 768 : 1024;
const MAX_STEPS_PER_FRAME = 4;
const STEP_BUDGET_MS = 14;
const START_PAUSE_MS = 700;
const EXACT_DETAIL = 64;
const TOAST_MS = 6000;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const ui = {
  form: $('#form'),
  go: $('#go'),
  stage: $('#stage'),
  canvas: $('#canvas'),
  preview: $('#preview'),
  play: $('#play'),
  reverse: $('#reverse'),
  save: $('#save'),
  saveMenu: $('#save-menu'),
  cancel: $('#cancel'),
  status: $('#status'),
  bar: $('#bar'),
  detail: $('#detail'),
  proximity: $('#proximity'),
  toast: $('#toast'),
  announce: $('#announce'),
};

/**
 * phase: 'loading' until something can be shown, 'working' while pixels are
 * being assigned, 'ready' when a result can play, 'saving' during an export.
 */
const state = {
  phase: 'loading',
  playing: false,
  barFrom: 0,
  /** @type {null | import('./export.js').Result & { sourceName: string, targetName: string }} */
  result: null,
  /** @type {null | Sim} */
  sim: null,
  /** Stops the work in progress, if any. */
  stop: null,
};

let renderer = null;

/* ---- Messages ---- */

let toastTimer;
function showError(message) {
  ui.toast.textContent = message;
  ui.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (ui.toast.hidden = true), TOAST_MS);
}

/* ---- Dock ---- */

function setBar(fraction) {
  ui.bar.style.setProperty('--done', fraction);
  ui.bar.setAttribute('aria-valuenow', Math.round(fraction * 100));
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function setButton(button, icon, label) {
  const use = button.querySelector('use');
  if (use.getAttribute('href') !== `#i-${icon}`) use.setAttribute('href', `#i-${icon}`);
  button.setAttribute('aria-label', label);
  button.title = label;
}

/** How far the picture is from original (0) to turned (1). */
function playedFraction() {
  const { sim, barFrom } = state;
  const goal = sim.backward ? 0 : 1;
  return barFrom + (goal - barFrom) * (sim.age / DURATION);
}

function updateDock() {
  const { phase, playing, sim } = state;
  const busy = phase === 'working' || phase === 'saving';
  ui.play.hidden = busy;
  ui.reverse.hidden = busy;
  ui.save.hidden = busy;
  ui.cancel.hidden = !busy;
  ui.preview.hidden = phase !== 'working';
  ui.play.disabled = ui.reverse.disabled = ui.save.disabled = phase !== 'ready';
  ui.go.disabled = phase === 'working' || phase === 'saving' || !source.image || !target.image;
  ui.go.textContent = phase === 'working' ? 'Turning' : 'Turn image';
  if (busy) toggleMenu(ui.save, false);
  if (phase !== 'ready') return;

  setBar(playedFraction());
  if (sim.done) {
    setButton(ui.play, 'replay', 'Replay');
    setText(ui.status, sim.backward ? 'Original' : 'Finished');
  } else {
    setButton(ui.play, playing ? 'pause' : 'play', playing ? 'Pause' : 'Play');
    setText(ui.status, !playing ? 'Paused' : sim.backward ? 'Turning back' : 'Turning');
  }
  if (sim.backward) setButton(ui.reverse, 'forward', 'Play forward');
  else setButton(ui.reverse, 'back', 'Play in reverse');
}

/* ---- Playing ---- */

let lastFrame = 0;
let owed = 0; // simulation steps not taken yet
let holdUntil = 0;

function play(pause = 0) {
  state.playing = true;
  owed = 0;
  lastFrame = performance.now();
  holdUntil = lastFrame + pause;
  requestAnimationFrame(tick);
  updateDock();
}

let ticking = 0;
function tick(now) {
  if (now === ticking || !state.playing || state.phase !== 'ready') return;
  ticking = now; // two requests can land on one frame
  requestAnimationFrame(tick);
  const { sim } = state;
  if (now < holdUntil) {
    lastFrame = now;
    return;
  }

  owed += (Math.max(0, now - lastFrame) / 1000) * STEPS_PER_SECOND;
  lastFrame = now;
  owed = Math.min(owed, MAX_STEPS_PER_FRAME);
  if (owed < 1) return;

  // Slow devices see slow motion rather than a frozen page.
  const began = performance.now();
  while (owed >= 1) {
    sim.step();
    owed--;
    if (performance.now() - began > STEP_BUDGET_MS) owed = 0;
  }
  renderer.draw(sim.positions);
  if (sim.done) {
    state.playing = false;
    ui.announce.textContent = sim.backward ? 'Back to the original.' : 'Finished turning.';
  }
  updateDock();
}

function showResult(result) {
  state.result = result;
  state.sim = new Sim(result.assignment, result.side);
  state.barFrom = 0;
  state.phase = 'ready';
  renderer.setPixels(result.source, result.side);
  ui.canvas.setAttribute(
    'aria-label',
    `${readable(result.sourceName)} turning into ${readable(result.targetName)}`,
  );
  mainColors(result.source).forEach((color, i) =>
    root.style.setProperty(`--light-${'abc'[i]}`, color),
  );

  if (reducedMotion.matches) {
    state.sim.finish();
    state.playing = false;
    renderer.draw(state.sim.positions);
    updateDock();
  } else {
    renderer.draw(state.sim.positions);
    play(START_PAUSE_MS);
  }
}

const readable = (name) => name.replaceAll('-', ' ');

ui.play.addEventListener('click', () => {
  const { sim, playing } = state;
  if (playing) {
    state.playing = false;
    updateDock();
    return;
  }
  if (sim.done) {
    sim.reset(sim.backward);
    state.barFrom = sim.backward ? 1 : 0;
    renderer.draw(sim.positions);
    play(START_PAUSE_MS / 2);
  } else {
    play();
  }
});

ui.reverse.addEventListener('click', () => {
  state.barFrom = playedFraction();
  state.sim.reverse();
  play();
});

/* ---- Turning ---- */

function turn() {
  if (ui.go.disabled) return;
  const settings = {
    side: Number(ui.detail.value),
    proximity: Number(ui.proximity.value),
    method: ui.form.elements.method.value,
  };
  const names = { sourceName: source.name, targetName: target.name };
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  let pixels;

  const finish = () => {
    worker.terminate();
    state.stop = null;
  };
  const giveUp = (message) => {
    finish();
    state.phase = state.result ? 'ready' : 'loading';
    if (!state.result) ui.status.textContent = 'Nothing turned yet';
    updateDock();
    if (message) showError(message);
  };

  worker.onerror = (event) => {
    console.error(event);
    giveUp("Couldn't start turning. Reload the page, or update your browser if it keeps happening.");
  };
  worker.onmessage = ({ data }) => {
    if (data.type === 'start') {
      pixels = data.source;
      drawPreview(pixels, null, settings.side);
      ui.preview.hidden = false;
    } else if (data.type === 'progress') {
      drawPreview(pixels, data.assignment, settings.side);
      setBar(data.progress);
      setText(ui.status, `Finding places, ${Math.round(data.progress * 100)}%`);
    } else if (data.type === 'done') {
      finish();
      showResult({ source: pixels, assignment: data.assignment, side: settings.side, ...names });
    } else if (data.type === 'error') {
      console.error(data.message);
      giveUp("Turning stopped partway. Try again, or lower the detail under Fine-tune.");
    }
  };

  state.stop = () => giveUp();
  state.phase = 'working';
  state.playing = false;
  setBar(0);
  ui.status.textContent = 'Finding places, 0%';
  ui.announce.textContent = 'Working out where every pixel goes.';
  updateDock();
  ui.preview.hidden = true; // keep the last result up until the crop arrives

  const job = { source: source.read(), target: target.read(), ...settings };
  worker.postMessage(job, [job.source.image.data.buffer, job.target.image.data.buffer]);

  const { top, bottom } = ui.stage.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight) {
    ui.stage.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  }
}

function drawPreview(rgb, assignment, side) {
  const { preview } = ui;
  if (preview.width !== side) preview.width = preview.height = side;
  const context = preview.getContext('2d');
  const image = context.createImageData(side, side);
  for (let place = 0; place < side * side; place++) {
    const from = (assignment ? assignment[place] : place) * 3;
    image.data[place * 4] = rgb[from];
    image.data[place * 4 + 1] = rgb[from + 1];
    image.data[place * 4 + 2] = rgb[from + 2];
    image.data[place * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}

ui.form.addEventListener('submit', (event) => {
  event.preventDefault();
  turn();
});
ui.cancel.addEventListener('click', () => state.stop?.());

/* ---- Saving ---- */

const SAVES = {
  image: { make: makeImage, label: 'Making the picture', problem: "Couldn't save the picture. Try again." },
  gif: { make: makeGif, label: 'Making the GIF', problem: "Couldn't make the GIF. Try the video instead." },
  video: { make: makeVideo, label: 'Recording', problem: "Couldn't record the video. Try the GIF instead." },
};

async function save(kind) {
  const { make, label, problem } = SAVES[kind];
  const { result } = state;
  const controller = new AbortController();
  const wasPlaying = state.playing;
  state.stop = () => controller.abort();
  state.phase = 'saving';
  state.playing = false;
  setBar(0);
  ui.status.textContent = label;
  ui.announce.textContent = `${label}.`;
  updateDock();
  ui.cancel.focus();

  let message = '';
  try {
    const onProgress = (progress) => {
      setBar(progress);
      setText(ui.status, `${label}, ${Math.round(progress * 100)}%`);
    };
    const blob = kind === 'image'
      ? await make(result)
      : await make(result, onProgress, controller.signal);
    download(blob, `${result.sourceName}-into-${result.targetName}`);
    ui.announce.textContent = 'Saved to your downloads.';
  } catch (error) {
    if (!controller.signal.aborted) {
      console.error(error);
      message = problem;
    }
  }
  state.stop = null;
  state.phase = 'ready';
  if (wasPlaying) play();
  else updateDock();
  ui.save.focus();
  if (message) showError(message);
}

/* ---- Menus ---- */

const menus = new Map(); // button -> menu

function toggleMenu(button, open) {
  const menu = menus.get(button);
  if (!menu || menu.hidden === !open) return;
  menu.hidden = !open;
  button.setAttribute('aria-expanded', open);
}

function addMenu(button, menu, onPick) {
  menus.set(button, menu);
  button.addEventListener('click', () => toggleMenu(button, menu.hidden));
  menu.addEventListener('click', (event) => {
    const item = event.target.closest('button');
    if (!item) return;
    toggleMenu(button, false);
    button.focus();
    onPick(item);
  });
}

document.addEventListener('pointerdown', (event) => {
  for (const [button, menu] of menus) {
    if (!menu.contains(event.target) && !button.contains(event.target)) toggleMenu(button, false);
  }
});
document.addEventListener('focusin', (event) => {
  for (const [button, menu] of menus) {
    if (!menu.contains(event.target) && !button.contains(event.target)) toggleMenu(button, false);
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  for (const [button, menu] of menus) {
    if (menu.hidden) continue;
    toggleMenu(button, false);
    button.focus();
  }
});

/* ---- Images ---- */

const events = { onChange: () => updateDock(), onError: showError };
const source = new Picker($('#source'), events);
const target = new Picker($('#target'), events);

for (const picker of [source, target]) {
  addMenu(
    picker.root.querySelector('.samples-toggle'),
    picker.root.querySelector('.samples'),
    (item) => picker.useSample(item.dataset.sample, item.textContent),
  );
}

$('#swap').addEventListener('click', (event) => {
  if (!source.image || !target.image) return;
  event.currentTarget.classList.toggle('is-turned');
  const { image, name, crop } = source;
  source.set(target.image, target.name, target.crop);
  target.set(image, name, crop);
});

// Without these, a near miss would make the browser leave for the file.
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => {
  event.preventDefault();
  const file = event.dataTransfer?.files[0];
  if (file && !event.target.closest('.picker')) source.useFile(file);
});
document.addEventListener('paste', (event) => {
  const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (!file) return;
  const picker = target.root.contains(document.activeElement) ? target : source;
  picker.useFile(file);
});

/* ---- Fine-tune ---- */

let chosenDetail = ui.detail.value; // what to go back to after Exact

function updateSettings() {
  const exact = ui.form.elements.method.value === 'exact';
  if (exact !== ui.detail.disabled) {
    if (exact) chosenDetail = ui.detail.value;
    ui.detail.disabled = exact;
    ui.detail.value = exact ? EXACT_DETAIL : chosenDetail;
  }
  for (const input of [ui.detail, ui.proximity]) {
    input.style.setProperty('--fill', (input.value - input.min) / (input.max - input.min));
  }
  const detail = `${ui.detail.value} × ${ui.detail.value}`;
  $('#detail-value').textContent = detail;
  ui.detail.setAttribute('aria-valuetext', `${ui.detail.value} by ${ui.detail.value} pixels`);
  $('#proximity-value').textContent = ui.proximity.value;
  $('#tune-now').textContent = `${detail}, ${exact ? 'exact' : 'fast'}`;
  $('#method-help').textContent = exact
    ? `Finds the best possible match. It is slow, so detail stays at ${EXACT_DETAIL} × ${EXACT_DETAIL}.`
    : 'Swaps pixels at random and keeps every swap that helps.';
}
ui.form.addEventListener('input', updateSettings);

/* ---- Theme ---- */

function setTheme(theme) {
  root.dataset.theme = theme;
  const other = theme === 'dark' ? 'light' : 'dark';
  setButton($('#theme'), theme === 'dark' ? 'sun' : 'moon', `Switch to ${other} theme`);
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#213030' : '#dde4e3';
}
$('#theme').addEventListener('click', () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  try {
    localStorage.setItem('theme', theme);
  } catch {
    // Private windows can refuse storage; the choice then lasts for this visit.
  }
});

/* ---- Start ---- */

/** A finished run ships with the page, so there is something to watch at once. */
async function loadDemo() {
  const response = await fetch(new URL('../assets/demo.bin', import.meta.url));
  if (!response.ok) throw new Error(`demo.bin: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const side = 128;
  const count = side * side;
  return {
    side,
    assignment: Uint32Array.from(new Uint16Array(buffer, 0, count)),
    source: new Uint8ClampedArray(buffer, count * 2, count * 3),
    sourceName: 'starry-night',
    targetName: 'cat',
  };
}

async function start() {
  setTheme(root.dataset.theme);
  updateSettings();
  updateDock();
  document.querySelectorAll('.dock, .swap').forEach(makeLiquid);
  addMenu(ui.save, ui.saveMenu, (item) => save(item.dataset.save));
  if (!videoType()) ui.saveMenu.querySelector('[data-save="video"]').hidden = true;
  renderer = createRenderer(ui.canvas, STAGE_SIZE);

  source.useSample('starry-night', 'The Starry Night');
  target.useSample('cat', 'Cat');
  try {
    const demo = await loadDemo();
    if (state.phase === 'loading') showResult(demo);
  } catch (error) {
    console.warn(error);
    if (state.phase === 'loading') ui.status.textContent = 'Nothing turned yet';
  }
}

start();
