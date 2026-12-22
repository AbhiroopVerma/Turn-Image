/**
 * Bends the light behind an element at its rim, like the edge of a lens.
 *
 * The rim is an SVG displacement map used as a backdrop filter. Only Chromium
 * browsers draw those, so elsewhere the frosted glass in the stylesheet stays.
 */

const SVG = 'http://www.w3.org/2000/svg';

const supported = Boolean(
  navigator.userAgentData?.brands.some(({ brand }) => brand === 'Chromium'),
);

let count = 0;

/**
 * @param {HTMLElement} element
 * @param {{ rim?: number, bend?: number }} [shape] how far in from the edge
 *   the light bends, and how much it bends, both in pixels
 */
export function makeLiquid(element, { rim = 22, bend = 46 } = {}) {
  if (!supported) return;

  const id = `lens-${++count}`;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'lens');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <filter id="${id}" x="0" y="0" width="100%" height="100%"
      filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse"
      color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="soft"/>
      <feImage x="0" y="0" preserveAspectRatio="none" result="map"/>
      <feDisplacementMap in="soft" in2="map" scale="${bend * 2}"
        xChannelSelector="R" yChannelSelector="G" result="bent"/>
      <feColorMatrix in="bent" type="saturate" values="1.5"/>
    </filter>`;
  document.body.append(svg);
  const image = svg.querySelector('feImage');

  let drawn = '';
  new ResizeObserver(() => {
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const key = `${width}x${height}`;
    if (!width || !height || key === drawn) return;
    drawn = key;
    const radius = Math.min(
      parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0,
      width / 2,
      height / 2,
    );
    image.setAttribute('width', width);
    image.setAttribute('height', height);
    image.setAttribute('href', lensMap(width, height, radius, rim));
    element.style.setProperty('--lens', `url(#${id})`);
    element.classList.add('is-liquid');
  }).observe(element);
}

/** Red and green hold the x and y shift; mid-grey means none. */
function lensMap(width, height, radius, rimWidth) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const map = context.createImageData(width, height);
  const rim = Math.min(rimWidth, width / 2, height / 2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Signed distance to a rounded rectangle, and the way out of it.
      const px = x + 0.5 - width / 2;
      const py = y + 0.5 - height / 2;
      const qx = Math.abs(px) - (width / 2 - radius);
      const qy = Math.abs(py) - (height / 2 - radius);
      const ox = Math.max(qx, 0);
      const oy = Math.max(qy, 0);
      const outside = Math.hypot(ox, oy);
      const depth = radius - outside - Math.min(Math.max(qx, qy), 0);

      let nx = 0;
      let ny = 0;
      if (outside > 0) {
        nx = (ox / outside) * Math.sign(px);
        ny = (oy / outside) * Math.sign(py);
      } else if (qx > qy) nx = Math.sign(px);
      else ny = Math.sign(py);

      const edge = Math.min(1, Math.max(0, 1 - depth / rim));
      const bend = edge * edge * 0.5;
      const i = (y * width + x) * 4;
      map.data[i] = Math.round(128 - nx * bend * 255);
      map.data[i + 1] = Math.round(128 - ny * bend * 255);
      map.data[i + 2] = 128;
      map.data[i + 3] = 255;
    }
  }
  context.putImageData(map, 0, 0);
  return canvas.toDataURL();
}
