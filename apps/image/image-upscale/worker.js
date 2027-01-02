importScripts('model.js');

// Predict four subpixel luma offsets from a centered 5x5 neighborhood.
// Bilinear chroma keeps the network small. Clamp edges instead of wrapping rows.
onmessage = ({data: {pixels, width, height}}) => {
  const kernel = new Float32Array(filters);
  const head = new Float32Array(projection);
  const patch = new Float32Array(25);
  const stride = width + 4;
  const luma = new Float32Array(5 * stride);
  const block = 32;
  const clampX = x => Math.max(0, Math.min(width - 1, x));

  function blend(j, u, v) {
    return (9*pixels[j] + 3*pixels[j+u] + 3*pixels[j+v] + pixels[j+u+v]) / 16;
  }

  function appendRow(y) {
    luma.copyWithin(0, stride);
    const start = Math.max(0, Math.min(height - 1, y)) * width;
    for (let x = -2; x < width + 2; x++) {
      const i = 4 * (start + clampX(x));
      luma[4 * stride + x + 2] = .299 * pixels[i] + .587 * pixels[i+1] + .114 * pixels[i+2];
    }
  }

  for (let y = -2; y < 2; y++) appendRow(y);
  for (let top = 0; top < height; top += block) {
    const rows = Math.min(height - top, block);
    const out = new Uint8ClampedArray(rows * width * 16);
    for (let y = top; y < top + rows; y++) {
      appendRow(y + 2);
      for (let x = 0; x < width; x++) {
        const center = luma[2 * stride + x + 2];
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 5; c++) patch[r * 5 + c] = luma[r * stride + x + c] - center;
        }
        let a = 0, b = 0, c = 0, d = 0;
        for (let f = 0, k = 0; f < 24; f++) {
          let sum = 0;
          for (let j = 0; j < 25; j++) sum += patch[j] * kernel[k++];
          if (sum <= 0) continue;
          a += sum * head[f];
          b += sum * head[f+24];
          c += sum * head[f+48];
          d += sum * head[f+72];
        }
        const i = (y * width + x) * 4;
        for (let dy = 0; dy < 2; dy++) {
          const v = dy ? (y + 1 < height ? width * 4 : 0) : (y ? -width * 4 : 0);
          for (let dx = 0; dx < 2; dx++) {
            const u = (clampX(x + dx * 2 - 1) - x) * 4;
            const dest = (((y - top) * 2 + dy) * width * 2 + x * 2 + dx) * 4;
            const predicted = center + (dy ? (dx ? d : c) : (dx ? b : a));
            const red = blend(i, u, v), green = blend(i+1, u, v), blue = blend(i+2, u, v);
            const detail = predicted - (.299*red + .587*green + .114*blue);
            out[dest] = red + detail;
            out[dest+1] = green + detail;
            out[dest+2] = blue + detail;
            out[dest+3] = 255;
          }
        }
      }
    }
    postMessage({top, rows, out}, [out.buffer]);
  }
};
