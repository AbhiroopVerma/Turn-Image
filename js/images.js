/** Turns files and sample addresses into pixels the worker can read. */

const LONGEST_SIDE = 1600;

/** @param {Blob} file */
export async function loadFile(file) {
  const address = URL.createObjectURL(file);
  try {
    return await loadAddress(address, file.name);
  } finally {
    URL.revokeObjectURL(address);
  }
}

/** @returns {Promise<{ canvas: HTMLCanvasElement, name: string }>} */
export async function loadAddress(address, name) {
  const image = new Image();
  image.src = address;
  await image.decode(); // applies the camera's rotation and rejects non-images
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) throw new Error('The image has no size');

  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#fff'; // what shows through transparent images
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, name: tidyName(name) };
}

function tidyName(name) {
  const words = (name ?? '')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return words || 'image';
}
