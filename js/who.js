// Quem é quem pela rede: cada celular manda para que lado aponta. Quem mira em mim aponta para o lado contrário do que eu vejo.
import { wrap, assign } from './core.js';
export class Who {
  constructor(game) { this.g = game; this.zero = null; this.sent = 0; this.at = 0; }
  /** Todos apontaram para o mesmo lado: daqui em diante os giros são comparáveis entre os celulares. */
  align() { this.zero = this.g.motion.hist.length ? this.g.motion.yaw : null; }
  get dir() { return this.zero === null ? null : wrap(this.g.motion.yaw - this.zero); }
  step(t) {
    const rv = this.g.rivals; if (rv.length < 2) return; const me = this.dir;
    if (t - this.sent > 150) { this.sent = t; if (me !== null) this.g.session.send({ t: 'dir', y: Math.round(me * 100) / 100 }); }
    if (t - this.at < 90) return; this.at = t;
    const ks = this.g.eyes.tracks.filter(k => !k.miss && k.solid).sort((a, b) => (b.p.b - b.p.t) - (a.p.b - a.p.t)).slice(0, 4); if (!ks.length) return;
    if (me !== null && rv.some(r => r.dir !== null)) {
      for (const k of ks) { const p = this.g.eyes.shifted(k, this.g.motion), side = Math.atan(((p.l + p.r) / 2 - 0.5) / this.g.eyes.focal); for (const r of rv) { const d = r.dir === null ? 1.2 : Math.abs(wrap(r.dir - me - side - Math.PI)), o = k.tag.d[r.id]; k.tag.d[r.id] = o === undefined ? d : o * 0.8 + d * 0.2; } k.tag.n++; }
      // só muda de opinião quando alguém está mesmo virado para cá; de costas, vale o que já se sabia
      const f = ks.filter(k => k.tag.n >= 3), ids = assign(f.map(k => rv.map(r => k.tag.d[r.id] ?? 1.2)), 0.35); f.forEach((k, i) => { const r = rv[ids[i]]; if (r && k.tag.d[r.id] < 0.8) this.name(ks, k, r.id); });
    }
    const left = rv.filter(r => !ks.some(k => k.tag.id === r.id)), un = ks.filter(k => !k.tag.id); if (left.length === 1 && un.length === 1) this.name(ks, un[0], left[0].id); // sobrou uma pessoa e um jogador
  }
  name(ks, k, id) { for (const o of ks) if (o !== k && o.tag.id === id) o.tag.id = 0; k.tag.id = id; }
  /** Palpite para o tiro não se perder: o celular virado mais para cá, entre os que não estão com outra pessoa da tela. */
  guess(p) { const d = p.tag.d, used = this.g.eyes.tracks.filter(k => k.tag !== p.tag).map(k => k.tag.id); return this.g.rivals.filter(r => !used.includes(r.id)).sort((a, b) => (d[a.id] ?? 9) - (d[b.id] ?? 9))[0]?.id ?? 0; }
}
