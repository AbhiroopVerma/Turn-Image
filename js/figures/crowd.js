/** The crowd simulation as loose dots, with its manners on switches. */

import { assign, scaleProximity } from '../core/assign.js';
import { DURATION, SPACE, STEPS_PER_SECOND, Sim } from '../core/sim.js';
import { colorOf, sample } from './pictures.js';

const SIDE = 32;
const SIZE = 640;

export async function crowd(root) {
  const canvas = root.querySelector('canvas');
  const play = root.querySelector('button');
  const space = root.querySelector('[name="space"]');
  const follow = root.querySelector('[name="follow"]');
  const context = canvas.getContext('2d');
  canvas.width = canvas.height = SIZE;

  const [source, target, engine] = await Promise.all([
    sample('starry-night', SIDE),
    sample('cat', SIDE),
    fetch(new URL('../core/engine.wasm', import.meta.url)).then((r) => r.arrayBuffer()),
  ]);
  const assignment = assign(await WebAssembly.compile(engine), {
    source, target, side: SIDE, proximity: scaleProximity(4, SIDE), method: 'fast',
  });
  const sim = new Sim(assignment, SIDE);
  const colors = Array.from({ length: sim.count }, (_, i) => colorOf(source, i));

  const draw = () => {
    context.clearRect(0, 0, SIZE, SIZE);
    const scale = SIZE / SPACE;
    const radius = (SIZE / SIDE) * 0.42;
    for (let i = 0; i < sim.count; i++) {
      context.fillStyle = colors[i];
      context.beginPath();
      context.arc(sim.positions[i * 2] * scale, sim.positions[i * 2 + 1] * scale, radius, 0, 7);
      context.fill();
    }
  };

  let playing = false;
  let last = 0;
  let owed = 0;
  const label = () => {
    play.textContent = playing ? 'Pause' : sim.done ? 'Play again' : 'Play';
  };
  const tick = (now) => {
    if (!playing) return;
    owed = Math.min(4, owed + (Math.max(0, now - last) / 1000) * STEPS_PER_SECOND);
    last = now;
    for (; owed >= 1; owed--) sim.step();
    draw();
    if (sim.age >= DURATION) {
      playing = false;
      label();
    } else requestAnimationFrame(tick);
  };
  const obey = () => {
    sim.keepsSpace = space.checked;
    sim.followsNeighbours = follow.checked;
  };
  for (const box of [space, follow]) box.addEventListener('change', obey);

  play.addEventListener('click', () => {
    if (sim.done) sim.reset(false);
    playing = !playing;
    last = performance.now();
    owed = 0;
    label();
    if (playing) requestAnimationFrame(tick);
  });
  obey();
  label();
  draw();
}
