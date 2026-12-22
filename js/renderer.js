/**
 * Draws the pixels as a Voronoi diagram: every point on the canvas takes the
 * colour of the nearest pixel, so a loose crowd still covers the picture and
 * a settled one forms a clean grid.
 *
 * The GPU version uses jump flooding, ported from the shaders in obamify by
 * Spu7Nix (MIT): https://github.com/Spu7Nix/obamify
 */

import { SPACE } from './core/sim.js';

const COVER = `#version 300 es
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const SEED_VERTEX = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D positions;
uniform int side;
flat out uint id;
void main() {
  vec2 at = texelFetch(positions, ivec2(gl_VertexID % side, gl_VertexID / side), 0).rg;
  gl_Position = vec4(at / ${SPACE.toFixed(1)} * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = 1.0;
  id = uint(gl_VertexID);
}`;

const SEED_FRAGMENT = `#version 300 es
precision highp int;
flat in uint id;
out uint nearest;
void main() { nearest = id; }`;

const FLOOD = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D ids;
uniform highp sampler2D positions;
uniform int side;
uniform int size;
uniform int jump;
out uint nearest;
const uint NONE = 0xffffffffu;
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec2 point = gl_FragCoord.xy * ${SPACE.toFixed(1)} / float(size);
  uint best = NONE;
  float least = 1e20;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 at = here + ivec2(x, y) * jump;
      if (at.x < 0 || at.y < 0 || at.x >= size || at.y >= size) continue;
      uint id = texelFetch(ids, at, 0).r;
      if (id == NONE) continue;
      int i = int(id);
      vec2 away = texelFetch(positions, ivec2(i % side, i / side), 0).rg - point;
      float squared = dot(away, away);
      if (squared < least) { least = squared; best = id; }
    }
  }
  nearest = best;
}`;

// The passes above keep row 0 at the top; the screen wants it at the bottom.
const SHADE = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D ids;
uniform sampler2D colors;
uniform int side;
uniform int size;
out vec4 color;
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  uint id = texelFetch(ids, ivec2(here.x, size - 1 - here.y), 0).r;
  int i = int(id);
  color = id == 0xffffffffu
    ? vec4(0.0, 0.0, 0.0, 1.0)
    : vec4(texelFetch(colors, ivec2(i % side, i / side), 0).rgb, 1.0);
}`;

/** Picks the GPU when there is one, and a plain canvas otherwise. */
export function createRenderer(canvas, size) {
  canvas.width = size;
  canvas.height = size;
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  return gl ? new GpuRenderer(canvas, gl, size) : new PlainRenderer(canvas, size);
}

class GpuRenderer {
  constructor(canvas, gl, size) {
    this.canvas = canvas;
    this.gl = gl;
    this.size = size;
    this.colors = null;
    this.side = 0;
    this.lastPositions = null;

    this.onLost = (event) => event.preventDefault();
    this.onRestored = () => {
      this.build();
      if (this.colors) this.setPixels(this.colors, this.side);
      if (this.lastPositions) this.draw(this.lastPositions);
    };
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.build();
  }

  build() {
    const { gl, size } = this;
    this.seed = program(gl, SEED_VERTEX, SEED_FRAGMENT);
    this.flood = program(gl, COVER, FLOOD);
    this.shade = program(gl, COVER, SHADE);
    this.vertexArray = gl.createVertexArray();
    this.positionTexture = texture(gl);
    this.colorTexture = texture(gl);
    this.layers = [0, 1].map(() => {
      const ids = texture(gl);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32UI, size, size);
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ids, 0,
      );
      return { ids, frame };
    });
  }

  /** @param {ArrayLike<number>} rgb colours of the source pixels */
  setPixels(rgb, side) {
    const { gl } = this;
    this.colors = rgb;
    this.side = side;
    const rgba = new Uint8Array(side * side * 4);
    for (let i = 0; i < side * side; i++) {
      rgba[i * 4] = rgb[i * 3];
      rgba[i * 4 + 1] = rgb[i * 3 + 1];
      rgba[i * 4 + 2] = rgb[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.colorTexture);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA8, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba,
    );
  }

  draw(positions) {
    const { gl, side, size, layers } = this;
    this.lastPositions = positions;
    if (gl.isContextLost()) return;

    gl.bindVertexArray(this.vertexArray);
    gl.viewport(0, 0, size, size);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.positionTexture);
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RG32F, side, side, 0, gl.RG, gl.FLOAT, positions,
    );
    gl.activeTexture(gl.TEXTURE0);

    let [read, write] = layers;
    gl.useProgram(this.seed.handle);
    gl.uniform1i(this.seed.at('positions'), 1);
    gl.uniform1i(this.seed.at('side'), side);
    gl.bindFramebuffer(gl.FRAMEBUFFER, read.frame);
    gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array(4).fill(0xffffffff));
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.drawArrays(gl.POINTS, 0, side * side);

    gl.useProgram(this.flood.handle);
    gl.uniform1i(this.flood.at('ids'), 0);
    gl.uniform1i(this.flood.at('positions'), 1);
    gl.uniform1i(this.flood.at('side'), side);
    gl.uniform1i(this.flood.at('size'), size);
    for (let jump = 2 ** Math.ceil(Math.log2(size) - 1); jump >= 1; jump /= 2) {
      gl.uniform1i(this.flood.at('jump'), jump);
      gl.bindFramebuffer(gl.FRAMEBUFFER, write.frame);
      gl.bindTexture(gl.TEXTURE_2D, read.ids);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [read, write] = [write, read];
    }

    gl.useProgram(this.shade.handle);
    gl.uniform1i(this.shade.at('ids'), 0);
    gl.uniform1i(this.shade.at('colors'), 1);
    gl.uniform1i(this.shade.at('side'), side);
    gl.uniform1i(this.shade.at('size'), size);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, read.ids);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTexture);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

class PlainRenderer {
  constructor(canvas, size) {
    this.canvas = canvas;
    this.size = size;
    this.context = canvas.getContext('2d', { alpha: false });
  }

  setPixels(rgb, side) {
    this.side = side;
    this.fills = Array.from(
      { length: side * side },
      (_, i) => `rgb(${rgb[i * 3]},${rgb[i * 3 + 1]},${rgb[i * 3 + 2]})`,
    );
  }

  draw(positions) {
    const { context, size, side, fills } = this;
    const scale = size / SPACE;
    const cell = Math.ceil(size / side);
    context.fillStyle = '#000';
    context.fillRect(0, 0, size, size);
    for (let i = 0; i < fills.length; i++) {
      context.fillStyle = fills[i];
      context.fillRect(
        Math.round(positions[i * 2] * scale - cell / 2),
        Math.round(positions[i * 2 + 1] * scale - cell / 2),
        cell,
        cell,
      );
    }
  }

  dispose() {}
}

function texture(gl) {
  const handle = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return handle;
}

function program(gl, vertex, fragment) {
  const handle = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(handle, shader);
  }
  gl.linkProgram(handle);
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = gl.getAttachedShaders(handle).map((s) => gl.getShaderInfoLog(s));
    throw new Error([gl.getProgramInfoLog(handle), ...logs].join('\n'));
  }
  const cache = new Map();
  const at = (name) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(handle, name));
    return cache.get(name);
  };
  return { handle, at };
}
