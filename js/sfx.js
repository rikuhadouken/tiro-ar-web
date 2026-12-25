const NAMES = ['tiro_fuzil', 'tiro_pistola', 'tiro_longe', 'vazio', 'troca', 'recarga', 'acerto', 'cabeca', 'dor', 'morte', 'eliminou', 'explosao', 'flash', 'fumaca_som', 'pino', 'alerta', 'inicio'];
let ctx = null; const bufs = {};
/** O navegador só libera som depois de um toque. */
export function unlock() {
  const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
  if (!ctx) { ctx = new A(); for (const n of NAMES) fetch(`snd/${n}.wav`).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).then(b => { bufs[n] = b; }).catch(() => {}); }
  if (ctx.state !== 'running') ctx.resume?.().catch(() => {});
}
export function play(n, vol = 1, rate = 1) { if (!ctx || !bufs[n] || ctx.state !== 'running') return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = bufs[n]; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(ctx.destination); s.start(); }
export const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* sem vibração */ } };
