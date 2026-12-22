/**
 * One of the two image wells. Shows the square that will be used, and lets
 * people drag, pinch, zoom, drop, upload or pick a sample.
 */

import { cropRect } from './core/crop.js';
import { loadAddress, loadFile } from './images.js';

const MAX_ZOOM = 5;
const VIEW_SIZE = 480;
const ARROWS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export class Picker {
  /**
   * @param {HTMLElement} root
   * @param {{ onChange: () => void, onError: (message: string) => void }} events
   */
  constructor(root, events) {
    this.root = root;
    this.events = events;
    this.view = root.querySelector('.well-view');
    this.zoom = root.querySelector('.zoom input');
    this.file = root.querySelector('input[type="file"]');
    this.context = this.view.getContext('2d');
    this.view.width = VIEW_SIZE;
    this.view.height = VIEW_SIZE;
    this.crop = { x: 0, y: 0, scale: 1 };
    this.image = null;
    this.name = '';
    this.loads = 0;
    this.pointers = new Map();
    this.listen();
  }

  listen() {
    const { view, zoom, file, root } = this;

    root.querySelector('.upload').addEventListener('click', () => file.click());
    file.addEventListener('change', () => {
      if (file.files[0]) this.useFile(file.files[0]);
      file.value = ''; // so the same file can be chosen again
    });
    zoom.addEventListener('input', () => this.setZoom(Number(zoom.value)));

    view.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      view.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
    });
    view.addEventListener('pointermove', (event) => this.onDrag(event));
    for (const type of ['pointerup', 'pointercancel']) {
      view.addEventListener(type, (event) => this.pointers.delete(event.pointerId));
    }
    // Trackpad pinches arrive as wheel events with the control key set.
    view.addEventListener('wheel', (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      this.setZoom(this.crop.scale * Math.exp(-event.deltaY / 100));
    }, { passive: false });
    view.addEventListener('keydown', (event) => {
      const arrow = ARROWS[event.key];
      if (arrow) this.pan(arrow[0] * 12, arrow[1] * 12);
      else if (event.key === '+' || event.key === '=') this.setZoom(this.crop.scale + 0.1);
      else if (event.key === '-') this.setZoom(this.crop.scale - 0.1);
      else return;
      event.preventDefault();
    });

    let depth = 0; // dragenter also fires for children
    const hasFile = (event) => event.dataTransfer?.types.includes('Files');
    root.addEventListener('dragenter', (event) => {
      if (!hasFile(event)) return;
      depth++;
      root.classList.add('is-over');
    });
    root.addEventListener('dragleave', (event) => {
      if (hasFile(event) && --depth <= 0) root.classList.remove('is-over');
    });
    root.addEventListener('drop', (event) => {
      depth = 0;
      root.classList.remove('is-over');
      const dropped = event.dataTransfer?.files[0];
      if (dropped) this.useFile(dropped);
    });
  }

  onDrag(event) {
    const before = this.pointers.get(event.pointerId);
    if (!before) return;
    const spread = () => {
      const [a, b] = [...this.pointers.values()];
      return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    const spreadBefore = spread();
    this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (spreadBefore) this.setZoom(this.crop.scale * (spread() / spreadBefore));

    const fingers = this.pointers.size;
    this.pan(
      (before[0] - event.clientX) / fingers,
      (before[1] - event.clientY) / fingers,
    );
  }

  /** Moves the square over the image by a distance in screen pixels. */
  pan(dx, dy) {
    if (!this.image) return;
    const { width, height } = this.image;
    const { side } = cropRect(width, height, this.crop);
    const scale = side / this.view.clientWidth;
    const move = (at, distance, room) =>
      room > 0 ? limit(at + ((distance * scale) / room) * 2, -1, 1) : at;
    this.setCrop({
      x: move(this.crop.x, dx, width - side),
      y: move(this.crop.y, dy, height - side),
    });
  }

  setZoom(value) {
    if (!this.image) return;
    const scale = limit(value, 1, MAX_ZOOM);
    // Keep whatever is in the middle of the square in the middle.
    const { width, height } = this.image;
    const before = cropRect(width, height, this.crop);
    const { side } = cropRect(width, height, { ...this.crop, scale });
    const keep = (start, length, old) => {
      const room = length - side;
      return room > 0 ? limit(((start + (before.side - side) / 2) / room) * 2 - 1, -1, 1) : old;
    };
    this.setCrop({
      x: keep(before.x, width, this.crop.x),
      y: keep(before.y, height, this.crop.y),
      scale,
    });
  }

  setCrop(change) {
    this.crop = { ...this.crop, ...change };
    this.draw();
    this.events.onChange();
  }

  draw() {
    const { width, height } = this.image;
    const { x, y, side } = cropRect(width, height, this.crop);
    this.context.imageSmoothingQuality = 'high';
    this.context.drawImage(this.image, x, y, side, side, 0, 0, VIEW_SIZE, VIEW_SIZE);
    this.zoom.value = this.crop.scale;
    this.zoom.style.setProperty('--fill', (this.crop.scale - 1) / (MAX_ZOOM - 1));
    this.zoom.setAttribute('aria-valuetext', `${this.crop.scale.toFixed(1)} times`);
    // Let the page scroll under a finger when there is nothing to drag to.
    this.view.style.touchAction = height > side ? 'none' : 'pan-y';
  }

  async useFile(file) {
    await this.use(() => loadFile(file), `Couldn't open ${file.name || 'that file'}. Try a JPG, PNG or WebP.`);
  }

  async useSample(name, label) {
    const address = new URL(`../assets/samples/${name}.jpg`, import.meta.url).href;
    await this.use(() => loadAddress(address, name), `Couldn't load ${label}. Check your connection and try again.`);
  }

  async use(load, problem) {
    const turn = ++this.loads;
    try {
      const { canvas, name } = await load();
      if (turn === this.loads) this.set(canvas, name); // a newer pick wins
    } catch (error) {
      console.warn(error);
      if (turn === this.loads) this.events.onError(problem);
    }
  }

  set(image, name, crop = { x: 0, y: 0, scale: 1 }) {
    this.image = image;
    this.name = name;
    this.setCrop(crop);
  }

  /** What the worker needs. */
  read() {
    const { width, height } = this.image;
    const { data } = this.image.getContext('2d').getImageData(0, 0, width, height);
    return { image: { width, height, data }, crop: this.crop };
  }
}

function limit(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
