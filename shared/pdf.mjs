import * as pdf from '/assets/vendor/pdfjs-6.5.438/pdf.min.mjs';

const root = new URL('/assets/vendor/pdfjs-6.5.438/', location.origin).href;
pdf.GlobalWorkerOptions.workerSrc = root + 'pdf.worker.min.mjs';

// Keep the existing tools on one API and resolve optional resources locally.
window['pdfjs-dist/build/pdf'] = {
  ...pdf,
  getDocument(options) {
    return pdf.getDocument({
      cMapUrl: root + 'cmaps/',
      cMapPacked: true,
      standardFontDataUrl: root + 'standard_fonts/',
      wasmUrl: root + 'wasm/',
      iccUrl: root + 'iccs/',
      ...options,
      isEvalSupported: false
    });
  }
};
