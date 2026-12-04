const OUTPUT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export const outputType = (file) => (file.type in OUTPUT ? file.type : 'image/png');
export const extension = (file) => OUTPUT[outputType(file)];

const decode = (file) => createImageBitmap(file, { imageOrientation: 'from-image' });

export async function inspect(file) {
  const bitmap = await decode(file);
  const size = { width: bitmap.width, height: bitmap.height };
  const scale = Math.min(1, 120 / Math.max(size.width, size.height));
  const canvas = draw(bitmap, Math.max(1, Math.round(size.width * scale)), Math.max(1, Math.round(size.height * scale)));
  bitmap.close();
  return { ...size, thumb: canvas.toDataURL('image/png') };
}

function draw(source, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This image is too large for your browser to resize.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

export async function resizeImage(file, { width, height }) {
  const bitmap = await decode(file);
  try {
    let source = bitmap;
    let w = bitmap.width;
    let h = bitmap.height;
    // Halving in steps keeps large reductions from looking jagged.
    while (w / 2 > width && h / 2 > height) {
      w = Math.round(w / 2);
      h = Math.round(h / 2);
      source = draw(source, w, h);
    }
    const canvas = draw(source, width, height);
    const type = outputType(file);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.92));
    if (!blob) throw new Error('Your browser couldn’t create an image that size. Try smaller dimensions.');
    return blob;
  } finally {
    bitmap.close();
  }
}
