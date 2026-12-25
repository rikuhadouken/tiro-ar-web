// Detector de pessoas fora da linha principal, para a tela não travar. Tudo roda no celular.
self.exports = {}; self.module = { exports: self.exports };
importScripts('../lib/mp/vision_bundle.js');
const { FilesetResolver, ObjectDetector } = self.module.exports.ObjectDetector ? self.module.exports : self.exports;
const url = p => new URL(p, self.location.href).href; let det = null, files = null;
async function make(gpu) {
  files ??= await FilesetResolver.forVisionTasks(url('../lib/mp'));
  const o = { baseOptions: { modelAssetPath: url(gpu ? '../model/gpu.tflite' : '../model/leve.tflite'), delegate: gpu ? 'GPU' : 'CPU' }, runningMode: 'IMAGE', scoreThreshold: 0.4, maxResults: 8, categoryAllowlist: ['person'] };
  if (gpu) o.canvas = new OffscreenCanvas(320, 320); return ObjectDetector.createFromOptions(files, o);
}
/** Tempo típico numa foto com uma pessoa; infinito se não a encontrar no lugar certo. */
async function bench(d) {
  const b = await createImageBitmap(await (await fetch(url('../model/teste.jpg'))).blob()), x = new OffscreenCanvas(b.width, b.height).getContext('2d'); x.drawImage(b, 0, 0); const img = x.getImageData(0, 0, b.width, b.height), ts = []; let ok = true;
  for (let i = 0; i < 6; i++) { const t = performance.now(), r = d.detect(img).detections; ts.push(performance.now() - t); ok = r.some(q => q.boundingBox.originX < 160 && q.boundingBox.originX + q.boundingBox.width > 160 && q.boundingBox.height > 120); if (ts[i] > 900) break; }
  return ok ? ts.slice(-3).sort((a, b) => a - b)[ts.length > 2 ? 1 : 0] : Infinity;
}
onmessage = async ({ data: m }) => {
  try {
    if (m.init) {
      det?.close(); det = null; let mode = m.init === 'gpu' ? 'gpu' : 'cpu', res;
      try { det = await make(mode === 'gpu'); } catch (e) { if (mode === 'cpu') throw e; mode = 'cpu'; det = await make(false); }
      if (m.init === 'medir') { // só na primeira vez: processador ou placa de vídeo, o que for mais rápido e acertar
        let g = null; try {
          res = { cpu: await bench(det) };
          if (res.cpu > 45) { postMessage({ testing: true }); g = await make(true); res.gpu = await bench(g); if (res.gpu < res.cpu) { det.close(); det = g; g = null; mode = 'gpu'; } }
        } catch (e) { res = { ...res, erro: String(e?.message ?? e) }; } try { g?.close(); } catch { /* já caiu */ }
      }
      postMessage({ ready: mode, bench: res });
    } else {
      const img = new ImageData(new Uint8ClampedArray(m.px), m.w, m.h), t = performance.now(), r = det.detect(img);
      postMessage({ id: m.id, ms: performance.now() - t, people: r.detections.map(d => ({ l: d.boundingBox.originX / m.w, t: d.boundingBox.originY / m.h, r: (d.boundingBox.originX + d.boundingBox.width) / m.w, b: (d.boundingBox.originY + d.boundingBox.height) / m.h, score: d.categories[0].score })) });
    }
  } catch (e) { postMessage({ error: String(e?.message ?? e), init: m.init, id: m.id }); }
};
