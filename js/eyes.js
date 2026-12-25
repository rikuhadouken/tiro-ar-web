// Câmera, sensor de giro e acompanhamento das pessoas entre uma detecção e outra.
import { clamp, headPart, iou, wrap } from './core.js';

/** Para onde a câmera aponta (radianos). Sem sensor fica em zero e o jogo segue sem compensar. */
export class Motion {
  constructor() { this.yaw = 0; this.pitch = 0; this.hist = []; this.on = false; }
  async start() { // no iPhone precisa ser chamado dentro de um toque
    if (this.on) return; const D = window.DeviceOrientationEvent; if (!D) return;
    try { if (D.requestPermission && await D.requestPermission() !== 'granted') return; } catch { return; }
    this.on = true; addEventListener('deviceorientation', e => this.set(e));
  }
  set(e) {
    if (e.alpha == null || e.beta == null) return; const k = Math.PI / 180, a = e.alpha * k, b = e.beta * k, g = e.gamma * k, ca = Math.cos(a), sa = Math.sin(a), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    // a câmera traseira olha para -Z do aparelho; aqui já em leste, norte e cima
    const x = -(ca * sg + sa * sb * cg), y = -(sa * sg - ca * sb * cg), z = -Math.cos(b) * cg;
    this.yaw = Math.atan2(x, y); this.pitch = Math.asin(clamp(z, -1, 1)); this.hist.push([performance.now(), this.yaw, this.pitch]); if (this.hist.length > 64) this.hist.shift();
  }
  at(t) { let b = null; for (const h of this.hist) if (!b || Math.abs(h[0] - t) < Math.abs(b[0] - t)) b = h; return b ? { yaw: b[1], pitch: b[2] } : { yaw: this.yaw, pitch: this.pitch }; }
}

export class Eyes {
  constructor(video, motion) {
    this.video = video; this.motion = motion; this.tracks = []; this.active = false; this.ms = 0; this.mode = ''; this.error = null; this.aspect = 16 / 9; this.focal = 0.78;
    this.cv = document.createElement('canvas'); this.cx = this.cv.getContext('2d', { willReadFrequently: true }); this.busy = true; this.runs = 0; this.n = 0; this.last = 0; this.id = 0; this.bad = 0;
    try { this.w = new Worker(new URL('./worker.js', import.meta.url)); } catch { this.error = 'Este navegador não consegue reconhecer pessoas'; return; }
    this.w.onmessage = e => this.back(e.data); this.w.onerror = () => { this.error = 'Este celular é antigo demais para reconhecer pessoas pelo navegador'; };
    let m = ''; try { m = localStorage.detector ?? ''; } catch { /* sem armazenamento */ } this.w.postMessage({ init: m === 'testando' ? 'cpu' : m || 'medir' }); // 'testando' que sobrou: a página caiu ao experimentar a placa de vídeo
  }
  back(m) {
    if (m.testing) { this.save('testando'); return; }
    if (m.ready) { this.mode = m.ready; this.bench = m.bench; this.busy = false; this.save(m.ready); return; }
    if (m.error) {
      console.warn('detector', m.error);
      if (this.mode === 'gpu') { this.mode = ''; this.w.postMessage({ init: 'cpu' }); } else if (m.init) this.error = 'Este celular não conseguiu ligar o reconhecimento de pessoas'; else { this.busy = false; if (++this.bad > 5) this.error = 'O reconhecimento de pessoas parou'; }
      return;
    }
    this.bad = 0; this.busy = false; if (m.id !== this.id) return;
    this.runs++; if (this.runs > 2) this.ms = this.ms ? this.ms * 0.85 + m.ms * 0.15 : m.ms;
    this.merge(m.people.map(p => { const c = this.crop, w = c.r - c.l, h = c.b - c.t, f = v => clamp(v, 0, 1); return { l: f(c.l + f(p.l) * w), t: f(c.t + f(p.t) * h), r: f(c.l + f(p.r) * w), b: f(c.t + f(p.b) * h), score: p.score }; }).filter(p => p.r - p.l > 0.01 && p.b - p.t > 0.04)); this.onSeen?.();
  }
  save(m) { try { localStorage.detector = m; } catch { /* sem armazenamento */ } }
  /** Chamado a cada quadro da tela; só trabalha quando dá. */
  step(t) {
    const v = this.video; if (!this.active || this.error || this.busy || v.readyState < 2 || !v.videoWidth || t - this.last < Math.max(60, this.ms * 1.6)) return;
    this.last = t; this.busy = true; this.id++; const W = v.videoWidth, H = v.videoHeight; this.aspect = W / H; this.shotAt = t - 50; this.dir = this.motion.at(this.shotAt);
    // o detector trabalha num quadrado e deforma o que não for: a imagem inteira vai com faixas pretas
    let c = this.nextCrop(this.dir); if (c.r - c.l === 1) { const q = Math.max(W, H), x = q / W / 2, y = q / H / 2; c = { l: 0.5 - x, t: 0.5 - y, r: 0.5 + x, b: 0.5 + y }; } this.crop = c;
    const w = 320, h = 320, kx = w / (c.r - c.l), ky = h / (c.b - c.t); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.cx.fillStyle = '#000'; this.cx.fillRect(0, 0, w, h); const l = Math.max(0, c.l), t0 = Math.max(0, c.t), r = Math.min(1, c.r), b = Math.min(1, c.b); this.cx.drawImage(v, l * W, t0 * H, (r - l) * W, (b - t0) * H, (l - c.l) * kx, (t0 - c.t) * ky, (r - l) * kx, (b - t0) * ky); const d = this.cx.getImageData(0, 0, w, h); this.img = new Uint8ClampedArray(d.data); this.w.postMessage({ id: this.id, w, h, px: d.data.buffer }, [d.data.buffer]);
  }
  shifted(k, d) { const dx = -wrap(d.yaw - k.yaw) * Math.cos(d.pitch) * this.focal, dy = (d.pitch - k.pitch) * this.focal * this.aspect; return { ...k.p, l: k.p.l + dx, r: k.p.r + dx, t: k.p.t + dy, b: k.p.b + dy }; }
  /** Só quem apareceu na última imagem em que deveria aparecer: quem entrou atrás da parede sai daqui na hora. */
  now() { return this.tracks.filter(k => !k.miss && k.solid).map(k => this.shifted(k, this.motion)); }
  /** Quem foi visto exatamente na última imagem analisada, na posição correspondente à direção [d]. */
  proof(d) { return this.tracks.filter(k => k.t === this.shotAt && k.solid).map(k => this.shifted(k, d)); }
  nextCrop(d) {
    this.n++; const a = this.aspect, all = { l: 0, t: 0, r: 1, b: 1 }, near = { l: 0.5 - 0.28 / a, t: 0.22, r: 0.5 + 0.28 / a, b: 0.78 }; // o recorte central enxerga quem está longe
    const far = p => Math.hypot((p.l + p.r) / 2 - 0.5, (p.t + p.b) / 2 - 0.5), b = this.tracks.map(k => this.shifted(k, d)).sort((x, y) => far(x) - far(y))[0];
    if (!b) return this.n % 2 ? near : all; if (this.n % 3 === 0) return this.n % 2 ? near : all;
    const s = Math.max((b.b - b.t) * 1.5, (b.r - b.l) * a * 1.6, 0.32); if (s > 0.85) return all;
    const l = clamp((b.l + b.r) / 2 - s / a / 2, 0, 1 - s / a), t = clamp((b.t + b.b) / 2 - s / 2, 0, 1 - s); return { l, t, r: l + s / a, b: t + s };
  }
  merge(found) {
    const c = this.crop, d = this.dir; let old = this.tracks.map(k => [k, this.shifted(k, d)]); const out = [], e = 0.012;
    for (const p of found) {
      if (out.some(o => iou(o.p, p) > 0.5)) continue;
      const m = old.filter(x => iou(x[1], p) > 0.15).sort((x, y) => iou(y[1], p) - iou(x[1], p))[0], o = m?.[1]; old = old.filter(x => iou(x[1], p) <= 0.15);
      if (o) { if (c.l > 0 && p.l < c.l + e) p.l = Math.min(p.l, o.l); if (c.t > 0 && p.t < c.t + e) p.t = Math.min(p.t, o.t); if (c.r < 1 && p.r > c.r - e) p.r = Math.max(p.r, o.r); if (c.b < 1 && p.b > c.b - e) p.b = Math.max(p.b, o.b); }
      p.rgb = this.shirt(p); out.push({ p, t: this.shotAt, yaw: d.yaw, pitch: d.pitch, miss: 0, solid: p.score >= 0.55 || !!m }); // detecção fraca e isolada pode ser uma mancha na parede
    }
    const max = clamp(Math.max(60, this.ms * 1.6) * 3.5, 350, 1000); // sumiu de uma imagem que mostrava o lugar dela: na segunda vez, esquece. Pessoa pequena na imagem inteira não conta, porque ali o detector falha mesmo.
    for (const [k, b] of old) { const w = Math.min(b.r, c.r) - Math.max(b.l, c.l), h = Math.min(b.b, c.b) - Math.max(b.t, c.t); if (w > 0 && h > 0 && w * h > 0.7 * (b.r - b.l) * (b.b - b.t) && (b.b - b.t) / (c.b - c.t) > 0.25) k.miss++; }
    this.tracks = out.concat(old.map(x => x[0]).filter(k => k.miss < 2 && this.shotAt - k.t < max));
  }
  /** Cor mediana do peito, na mesma imagem que o detector viu. */
  shirt(p) {
    const c = this.crop, w = this.cv.width, h = this.cv.height, head = headPart(p, this.aspect), R = [], G = [], B = [];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const x = (p.l + p.r) / 2 + (p.r - p.l) * 0.2 * (i - 3.5) / 3.5, y = p.t + (p.b - p.t) * (head + 0.12 + 0.2 * j / 7), o = (clamp(Math.floor((y - c.t) / (c.b - c.t) * h), 0, h - 1) * w + clamp(Math.floor((x - c.l) / (c.r - c.l) * w), 0, w - 1)) * 4;
      R.push(this.img[o]); G.push(this.img[o + 1]); B.push(this.img[o + 2]);
    }
    const m = a => a.sort((x, y) => x - y)[32]; return m(R) << 16 | m(G) << 8 | m(B);
  }
  close() { this.active = false; this.tracks = []; }
}
