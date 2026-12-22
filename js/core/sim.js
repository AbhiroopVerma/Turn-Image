/**
 * Moves the pixels from their own place to their new one like a crowd: each
 * one is pulled home, keeps some personal space and drifts with its
 * neighbours.
 *
 * Ported from `src/app/morph_sim.rs` in obamify by Spu7Nix (MIT):
 * https://github.com/Spu7Nix/obamify
 */

/** The simulation's own square space; obamify tunes its forces for this. */
export const SPACE = 1024;
export const STEPS_PER_SECOND = 60;

/** obamify never stops; here a run lasts this long and ends pixel-perfect. */
export const DURATION = 14 * STEPS_PER_SECOND;
const SETTLE_FROM = 11 * STEPS_PER_SECOND;
const SETTLE_RATE = 0.035;

const PULL = 0.13;
const PERSONAL_SPACE = 0.95;
const MAX_SPEED = 6;
const DAMPING = 0.97;
const ALIGNMENT = 0.8;
const COHESION = 0.8;

export class Sim {
  /** @param {Uint32Array} assignment source pixel per target position */
  constructor(assignment, side) {
    const count = side * side;
    this.side = side;
    this.count = count;
    this.cell = SPACE / side;
    this.assignment = assignment;

    /** The crowd's manners. The explainer page switches them off to compare. */
    this.keepsSpace = true;
    this.followsNeighbours = true;

    /** Interleaved x, y per source pixel, ready to upload as a texture. */
    this.positions = new Float32Array(count * 2);
    this.velocities = new Float32Array(count * 2);
    this.forces = new Float32Array(count * 2);
    this.goals = new Float32Array(count * 2);

    // Buckets for the neighbour search, one per grid cell.
    this.bucketOf = new Uint32Array(count);
    this.bucketStart = new Uint32Array(count + 1);
    this.bucketItems = new Uint32Array(count);

    this.reset(false);
  }

  /** Puts every pixel at the start. Backward plays from target to source. */
  reset(backward) {
    this.backward = backward;
    this.placeAt(this.positions, backward);
    this.placeAt(this.goals, !backward);
    this.velocities.fill(0);
    this.age = 0;
  }

  /** Jumps straight to the last frame. */
  finish() {
    this.positions.set(this.goals);
    this.velocities.fill(0);
    this.age = DURATION;
  }

  /** Changes direction from wherever the pixels are now. */
  reverse() {
    this.backward = !this.backward;
    this.placeAt(this.goals, !this.backward);
    this.age = 0;
  }

  placeAt(out, turned) {
    const { side, cell, assignment } = this;
    for (let place = 0; place < this.count; place++) {
      const pixel = turned ? assignment[place] : place;
      out[pixel * 2] = ((place % side) + 0.5) * cell;
      out[pixel * 2 + 1] = (Math.floor(place / side) + 0.5) * cell;
    }
  }

  get done() {
    return this.age >= DURATION;
  }

  /** Advances one sixtieth of a second. */
  step() {
    if (this.done) return;
    this.fillBuckets();
    this.pullHome();
    this.meetNeighbours();
    this.move();
    this.age++;
    if (this.age > SETTLE_FROM) this.settle();
    if (this.done) this.finish();
  }

  fillBuckets() {
    const { count, side, cell, positions, bucketOf, bucketStart, bucketItems } = this;
    const last = side - 1;
    bucketStart.fill(0);
    for (let i = 0; i < count; i++) {
      const col = clampIndex(positions[i * 2] / cell, last);
      const row = clampIndex(positions[i * 2 + 1] / cell, last);
      const bucket = row * side + col;
      bucketOf[i] = bucket;
      bucketStart[bucket + 1]++;
    }
    for (let b = 0; b < count; b++) bucketStart[b + 1] += bucketStart[b];
    // Filling from the back turns each end offset into a start offset.
    for (let i = count - 1; i >= 0; i--) {
      bucketItems[--bucketStart[bucketOf[i] + 1]] = i;
    }
    // The starts now sit one slot to the right.
    bucketStart.copyWithin(0, 1);
    bucketStart[count] = count;
  }

  pullHome() {
    const { count, positions, goals, forces } = this;
    const seconds = this.age / STEPS_PER_SECOND;
    const pull = Math.min((seconds * PULL) ** 3, 1000) / SPACE;
    const margin = this.cell * PERSONAL_SPACE * 0.5;
    const far = SPACE - margin;

    for (let i = 0; i < count * 2; i += 2) {
      const x = positions[i];
      const y = positions[i + 1];
      const dx = goals[i] - x;
      const dy = goals[i + 1] - y;
      const force = Math.sqrt(dx * dx + dy * dy) * pull;
      let fx = dx * force;
      let fy = dy * force;

      // Walls push back.
      if (x < margin) fx += (margin - x) / margin;
      else if (x > far) fx -= (x - far) / margin;
      if (y < margin) fy += (margin - y) / margin;
      else if (y > far) fy -= (y - far) / margin;

      forces[i] = fx;
      forces[i + 1] = fy;
    }
  }

  meetNeighbours() {
    const { count, side, cell, positions, velocities, forces } = this;
    const { bucketOf, bucketStart, bucketItems } = this;
    const space = cell * PERSONAL_SPACE;
    const spaceSquared = space * space;
    const push = this.keepsSpace ? 1 - COHESION : 0;
    const alignment = this.followsNeighbours ? ALIGNMENT : 0;

    for (let i = 0; i < count; i++) {
      const x = positions[i * 2];
      const y = positions[i * 2 + 1];
      const col = bucketOf[i] % side;
      const row = (bucketOf[i] / side) | 0;
      const colFrom = col > 0 ? col - 1 : 0;
      const colTo = col < side - 1 ? col + 1 : col;
      const rowTo = row < side - 1 ? row + 1 : row;

      let fx = 0;
      let fy = 0;
      let driftX = 0;
      let driftY = 0;
      let weights = 0;

      for (let r = row > 0 ? row - 1 : 0; r <= rowTo; r++) {
        // Buckets in a row are contiguous, so one run covers three columns.
        const end = bucketStart[r * side + colTo + 1];
        for (let k = bucketStart[r * side + colFrom]; k < end; k++) {
          const other = bucketItems[k];
          const dx = positions[other * 2] - x;
          const dy = positions[other * 2 + 1] - y;
          const squared = dx * dx + dy * dy;
          if (squared >= spaceSquared || other === i) continue;

          if (squared === 0) {
            // Exactly on top of each other: nudge the pair apart.
            const side = other > i ? 1 : -1;
            const angle = (i + other) * 2.399963;
            fx += Math.cos(angle) * 0.05 * side;
            fy += Math.sin(angle) * 0.05 * side;
            continue;
          }

          const distance = Math.sqrt(squared);
          const weight = (space - distance) / (space * distance);
          // Neighbours repel, and obamify's stroke cohesion takes most of
          // that back, which is what makes the crowd flow instead of bounce.
          fx -= dx * weight * push;
          fy -= dy * weight * push;
          driftX += velocities[other * 2] * weight;
          driftY += velocities[other * 2 + 1] * weight;
          weights += weight;
        }
      }

      if (weights > 0) {
        fx += (driftX / weights - velocities[i * 2]) * alignment;
        fy += (driftY / weights - velocities[i * 2 + 1]) * alignment;
      }
      forces[i * 2] += fx;
      forces[i * 2 + 1] += fy;
    }
  }

  /** Eases out the last fraction of a cell, which the crowd never closes. */
  settle() {
    const { positions, goals } = this;
    for (let i = 0; i < positions.length; i++) {
      positions[i] += (goals[i] - positions[i]) * SETTLE_RATE;
    }
  }

  move() {
    const { positions, velocities, forces } = this;
    for (let i = 0; i < positions.length; i++) {
      const velocity = (velocities[i] + forces[i]) * DAMPING;
      velocities[i] = velocity;
      positions[i] +=
        velocity > MAX_SPEED ? MAX_SPEED : velocity < -MAX_SPEED ? -MAX_SPEED : velocity;
    }
  }
}

function clampIndex(value, last) {
  if (!(value > 0)) return 0;
  return value > last ? last : value | 0;
}
