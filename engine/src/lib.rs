//! Decides where every pixel of the source goes so that, together, they look
//! like the target. No pixel is recoloured, added or dropped.
//!
//! Ported from `src/app/calculate/mod.rs` in obamify by Spu7Nix (MIT):
//! https://github.com/Spu7Nix/obamify
//!
//! JavaScript owns the loop. It writes two RGB images into memory, calls
//! `prepare`, then calls `fast_round` or `exact_step` until the work is done,
//! and reads the assignment back: for each target position, the index of the
//! source pixel that ends up there.

use std::ptr::addr_of_mut;

const MAX_SIDE: usize = 256;
const MAX_PIXELS: usize = MAX_SIDE * MAX_SIDE;

/// obamify's colour weight for custom targets: every pixel counts equally.
const COLOR_WEIGHT: i32 = 255;

/// Same images, same seed, same picture.
const SEED: u32 = 12345;

/// One target position and the source pixel that currently sits on it.
/// Kept in a single cache line, because the fast method jumps around at random.
#[repr(C, align(64))]
#[derive(Clone, Copy)]
struct Cell {
    target: [i32; 3],
    color: [i32; 3],
    from_x: i32,
    from_y: i32,
    cost: f64,
}

const EMPTY_CELL: Cell = Cell {
    target: [0; 3],
    color: [0; 3],
    from_x: 0,
    from_y: 0,
    cost: 0.0,
};

struct Engine {
    side: usize,
    proximity: f64,
    random: u32,
    cells: Vec<Cell>,
    exact: Option<Exact>,
}

static mut SOURCE: [u8; MAX_PIXELS * 3] = [0; MAX_PIXELS * 3];
static mut TARGET: [u8; MAX_PIXELS * 3] = [0; MAX_PIXELS * 3];
static mut ASSIGNMENT: [u32; MAX_PIXELS] = [0; MAX_PIXELS];
static mut ENGINE: Option<Engine> = None;

// WebAssembly runs this module on one thread, so the statics are never shared.
#[allow(static_mut_refs)]
fn engine() -> &'static mut Engine {
    unsafe { ENGINE.as_mut().expect("prepare must be called first") }
}

#[unsafe(no_mangle)]
pub extern "C" fn source_ptr() -> *mut u8 {
    addr_of_mut!(SOURCE).cast()
}

#[unsafe(no_mangle)]
pub extern "C" fn target_ptr() -> *mut u8 {
    addr_of_mut!(TARGET).cast()
}

#[unsafe(no_mangle)]
pub extern "C" fn assignment_ptr() -> *mut u32 {
    addr_of_mut!(ASSIGNMENT).cast()
}

/// Colour difference, plus a steep penalty for travelling far. The spatial
/// part passes 2^32 easily; an f64 holds every value it can take exactly.
#[inline(always)]
fn pair_cost(color: [i32; 3], target: [i32; 3], dx: i32, dy: i32, proximity: f64) -> f64 {
    let r = color[0] - target[0];
    let g = color[1] - target[1];
    let b = color[2] - target[2];
    let spatial = f64::from(dx * dx + dy * dy) * proximity;
    f64::from((r * r + g * g + b * b) * COLOR_WEIGHT) + spatial * spatial
}

/// Starts over with the images in memory, every pixel in its own place.
#[unsafe(no_mangle)]
#[allow(static_mut_refs)]
pub extern "C" fn prepare(side: usize, proximity: f64) {
    let side = side.min(MAX_SIDE);
    let (source, target) = unsafe { (&SOURCE, &TARGET) };
    let rgb = |image: &[u8], i: usize| {
        [
            i32::from(image[i * 3]),
            i32::from(image[i * 3 + 1]),
            i32::from(image[i * 3 + 2]),
        ]
    };
    let mut cells = vec![EMPTY_CELL; side * side];
    for (i, cell) in cells.iter_mut().enumerate() {
        cell.target = rgb(target, i);
        cell.color = rgb(source, i);
        cell.from_x = (i % side) as i32;
        cell.from_y = (i / side) as i32;
        cell.cost = pair_cost(cell.color, cell.target, 0, 0, proximity);
    }
    unsafe {
        ENGINE = Some(Engine {
            side,
            proximity,
            random: SEED,
            cells,
            exact: None,
        });
    }
}

/// mulberry32
#[inline(always)]
fn next_random(state: &mut u32) -> u32 {
    *state = state.wrapping_add(0x6d2b_79f5);
    let mut t = *state;
    t = (t ^ (t >> 15)).wrapping_mul(t | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    t ^ (t >> 14)
}

/// The fast method. Picks two pixels at random, no further apart than
/// `radius` on either axis, and swaps them whenever that lowers the total
/// cost. Returns how many of the `tries` ended in a swap.
#[unsafe(no_mangle)]
pub extern "C" fn fast_round(radius: i32, tries: u32) -> u32 {
    let Engine {
        side,
        proximity,
        random,
        cells,
        ..
    } = engine();
    let (side, proximity) = (*side as i32, *proximity);
    let last = side - 1;
    let span = (radius * 2 + 1) as u32;
    let mut swaps = 0;

    for _ in 0..tries {
        let first = next_random(random);
        let second = next_random(random);
        let ax = (((first & 0xffff) * side as u32) >> 16) as i32;
        let ay = (((first >> 16) * side as u32) >> 16) as i32;
        let bx = (ax - radius + (((second & 0xffff) * span) >> 16) as i32).clamp(0, last);
        let by = (ay - radius + (((second >> 16) * span) >> 16) as i32).clamp(0, last);
        let a_index = (ay * side + ax) as usize;
        let b_index = (by * side + bx) as usize;
        let a = cells[a_index];
        let b = cells[b_index];

        let a_on_b = pair_cost(a.color, b.target, a.from_x - bx, a.from_y - by, proximity);
        let b_on_a = pair_cost(b.color, a.target, b.from_x - ax, b.from_y - ay, proximity);

        if a_on_b + b_on_a < a.cost + b.cost {
            cells[a_index] = Cell { target: a.target, cost: b_on_a, ..b };
            cells[b_index] = Cell { target: b.target, cost: a_on_b, ..a };
            swaps += 1;
        }
    }
    swaps
}

/// Copies the fast method's current answer to `ASSIGNMENT`.
#[unsafe(no_mangle)]
#[allow(static_mut_refs)]
pub extern "C" fn write_fast() {
    let engine = engine();
    let assignment = unsafe { &mut ASSIGNMENT };
    for (slot, cell) in assignment.iter_mut().zip(&engine.cells) {
        *slot = (cell.from_y * engine.side as i32 + cell.from_x) as u32;
    }
}

const NONE: usize = usize::MAX;

/// The exact method: Kuhn-Munkres (the Hungarian algorithm), which finds the
/// assignment with the lowest possible cost. Its time grows with the cube of
/// the pixel count, so it only suits small grids.
struct Exact {
    target_to_source: Vec<usize>,
    source_to_target: Vec<usize>,
    target_label: Vec<f64>,
    source_label: Vec<f64>,
    /// Smallest margin from the path to each source, and the target it is from.
    slack: Vec<f64>,
    slack_from: Vec<u32>,
    /// 0 while a source is off the path, infinity once it is on it.
    taken: Vec<f64>,
    /// Sources on the path, with the label change at which each one joined.
    path: Vec<(usize, f64)>,
    /// Source colours by channel, and spatial costs by offset.
    channels: [Vec<f32>; 3],
    spatial: Vec<f64>,
    row: Vec<f64>,
}

#[unsafe(no_mangle)]
pub extern "C" fn exact_prepare() {
    let engine = engine();
    let side = engine.side;
    let count = side * side;
    let channel = |c: usize| engine.cells.iter().map(|p| p.color[c] as f32).collect();
    let mut exact = Exact {
        target_to_source: vec![NONE; count],
        source_to_target: vec![NONE; count],
        target_label: vec![0.0; count],
        source_label: vec![0.0; count],
        slack: vec![0.0; count],
        slack_from: vec![0; count],
        taken: vec![0.0; count],
        path: Vec::with_capacity(count),
        channels: [channel(0), channel(1), channel(2)],
        spatial: (0..count)
            .map(|i| {
                let (dx, dy) = (i % side, i / side);
                ((dx * dx + dy * dy) as f64 * engine.proximity).powi(2)
            })
            .collect(),
        row: vec![0.0; count],
    };
    // The labels start feasible: the cheapest cost for each target, and zero
    // for each source.
    for t in 0..count {
        exact.fill_row(&engine.cells, side, t);
        exact.target_label[t] = exact.row.iter().copied().fold(f64::INFINITY, f64::min);
    }
    engine.exact = Some(exact);
}

/// Settles one more target position. Call it for every `root` in order.
#[unsafe(no_mangle)]
pub extern "C" fn exact_step(root: usize) {
    let Engine {
        side, cells, exact, ..
    } = engine();
    let exact = exact.as_mut().expect("exact_prepare must be called first");
    exact.step(cells, *side, root);
}

/// Copies the exact method's current answer to `ASSIGNMENT`. Positions that
/// are not settled yet show their own source pixel.
#[unsafe(no_mangle)]
#[allow(static_mut_refs)]
pub extern "C" fn write_exact() {
    let exact = engine().exact.as_ref().expect("exact_prepare must be called first");
    let assignment = unsafe { &mut ASSIGNMENT };
    for (t, &s) in exact.target_to_source.iter().enumerate() {
        assignment[t] = if s == NONE { t } else { s } as u32;
    }
}

impl Exact {
    /// Fills `row` with the cost of putting each source pixel at target `t`.
    fn fill_row(&mut self, cells: &[Cell], side: usize, t: usize) {
        let [r, g, b] = cells[t].target.map(|v| v as f32);
        let (tx, ty) = (t % side, t / side);
        let weight = COLOR_WEIGHT as f32;
        for y in 0..side {
            let span = y * side..(y + 1) * side;
            let spatial = &self.spatial[y.abs_diff(ty) * side..][..side];
            let row = &mut self.row[span.clone()];
            let reds = &self.channels[0][span.clone()];
            let greens = &self.channels[1][span.clone()];
            let blues = &self.channels[2][span];
            for x in 0..side {
                let (dr, dg, db) = (reds[x] - r, greens[x] - g, blues[x] - b);
                // The squared distance is under 2^24, so the f32 is exact.
                let color = dr * dr + dg * dg + db * db;
                row[x] = f64::from(color) * f64::from(weight) + spatial[x.abs_diff(tx)];
            }
        }
    }

    fn step(&mut self, cells: &[Cell], side: usize, root: usize) {
        self.slack.fill(f64::INFINITY);
        self.taken.fill(0.0);
        self.path.clear();
        // The label change so far. Slacks are stored relative to it, which
        // saves rewriting all of them each time the path grows.
        let mut total = 0.0;
        let mut current = root;

        let end = loop {
            self.fill_row(cells, side, current);
            let base = total - self.target_label[current];
            let mut least = f64::INFINITY;
            for ((((&cost, &label), &taken), slack), from) in self
                .row
                .iter()
                .zip(&self.source_label)
                .zip(&self.taken)
                .zip(&mut self.slack)
                .zip(&mut self.slack_from)
            {
                let margin = cost + base - label;
                let closer = margin < *slack && taken == 0.0;
                *slack = if closer { margin } else { *slack };
                *from = if closer { current as u32 } else { *from };
                least = least.min(*slack + taken);
            }
            let next = self
                .slack
                .iter()
                .zip(&self.taken)
                .position(|(&slack, &taken)| slack + taken == least)
                .expect("a free source is always left");

            total = least;
            self.taken[next] = f64::INFINITY;
            self.path.push((next, total));
            match self.source_to_target[next] {
                NONE => break next,
                target => current = target,
            }
        };

        self.target_label[root] += total;
        for &(s, joined) in &self.path {
            if s != end {
                self.target_label[self.source_to_target[s]] += total - joined;
                self.source_label[s] -= total - joined;
            }
        }

        // Flip the edges along the path that was found.
        let mut s = end;
        while s != NONE {
            let t = self.slack_from[s] as usize;
            let previous = self.target_to_source[t];
            self.source_to_target[s] = t;
            self.target_to_source[t] = s;
            s = previous;
        }
    }
}
