import createEncoder from './encoder.mjs';

let codec;

self.onmessage = async ({data: {pixels, width, height, quality}}) => {
  try {
    codec ??= createEncoder();
    const module = await codec;
    const bytes = module.encode(new Uint8Array(pixels), width, height, quality);
    if (!bytes.length) throw new Error('Empty HEIC result');
    self.postMessage(bytes, [bytes.buffer]);
  } catch {
    self.postMessage(null);
  }
};
