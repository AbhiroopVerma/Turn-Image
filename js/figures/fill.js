/** Jump flooding, one jump at a time, on a grid small enough to follow. */

import { colorOf, sample } from './pictures.js';

const SIZE = 64;
const DOTS = 40;
const NONE = -1;

export async function fill(root) {
  const canvas = root.querySelector('canvas');
  const next = root.querySelector('[data-do="next"]');
  const reset = root.querySelector('[data-do="reset"]');
  const note = root.querySelector('[role="status"]');
  const context = canvas.getContext('2d');
  const scale = 10;
  canvas.width = canvas.height = SIZE * scale;
  const rgb = await sample('starry-night', SIZE);

  let dots;
  let nearest;
  let jump;

  function scatter() {
    dots = Array.from({ length: DOTS }, () => ({
      x: Math.floor(Math.random() * SIZE),
      y: Math.floor(Math.random() * SIZE),
    }));
    nearest = new Int32Array(SIZE * SIZE).fill(NONE);
    dots.forEach(({ x, y }, i) => (nearest[y * SIZE + x] = i));
    jump = SIZE / 2;
    draw();
    note.textContent = `${DOTS} dots, and a lot of empty squares.`;
    next.textContent = `Jump ${jump} squares`;
    next.disabled = false;
  }

  function flood() {
    const out = nearest.slice();
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        let least = Infinity;
        for (let dy = -jump; dy <= jump; dy += jump) {
          for (let dx = -jump; dx <= jump; dx += jump) {
            const col = x + dx;
            const row = y + dy;
            if (col < 0 || row < 0 || col >= SIZE || row >= SIZE) continue;
            const dot = nearest[row * SIZE + col];
            if (dot === NONE) continue;
            const away = (dots[dot].x - x) ** 2 + (dots[dot].y - y) ** 2;
            if (away < least) {
              least = away;
              out[y * SIZE + x] = dot;
            }
          }
        }
      }
    }
    nearest = out;
  }

  function draw() {
    context.clearRect(0, 0, canvas.width, canvas.height);
    const colors = dots.map(({ x, y }) => colorOf(rgb, y * SIZE + x));
    nearest.forEach((dot, i) => {
      if (dot === NONE) return;
      context.fillStyle = colors[dot];
      context.fillRect((i % SIZE) * scale, Math.floor(i / SIZE) * scale, scale, scale);
    });
    for (const { x, y } of dots) {
      context.beginPath();
      context.arc((x + 0.5) * scale, (y + 0.5) * scale, scale * 0.6, 0, 7);
      context.fillStyle = '#fff';
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = '#15302e';
      context.stroke();
    }
  }

  next.addEventListener('click', () => {
    flood();
    draw();
    const filled = nearest.reduce((sum, dot) => sum + (dot !== NONE), 0);
    const share = Math.floor((filled / nearest.length) * 100);
    jump /= 2;
    if (jump >= 1) {
      note.textContent = `${share}% of the squares have found a dot.`;
      next.textContent = `Jump ${jump} ${jump === 1 ? 'square' : 'squares'}`;
    } else {
      note.textContent = 'Every square now has the colour of its nearest dot. It took six jumps.';
      next.textContent = 'Filled';
      next.disabled = true;
    }
  });
  reset.addEventListener('click', scatter);
  scatter();
}
