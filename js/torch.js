/** Lanterna deste celular, que pisca quando a flash que você jogou estoura. Nem todo navegador deixa usar. */
export class Torch {
  constructor(track) { this.track = track; this.q = Promise.resolve(); }
  get ok() { try { return !!this.track()?.getCapabilities?.().torch; } catch { return false; } }
  set(on) { return this.q = this.q.then(() => this.track().applyConstraints({ advanced: [{ torch: on }] })).catch(() => {}); }
  async pulse(ms) { await this.set(true); await new Promise(r => setTimeout(r, ms)); await this.set(false); }
}
