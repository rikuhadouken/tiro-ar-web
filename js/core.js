// Regras do jogo, iguais às do Android (core/) e do iPhone (ios/Core). Mudou lá, mude aqui.
export const WEAPONS = {
  FUZIL: { id: 'FUZIL', damage: 16, interval: 150, mag: 30, reserve: 90, reload: 2200, auto: true },
  PISTOLA: { id: 'PISTOLA', damage: 22, interval: 230, mag: 12, reserve: 48, reload: 1400, auto: false },
};
export const NADES = {
  EXPLOSIVA: { id: 'EXPLOSIVA', label: 'GRANADA', perLife: 1, fuse: 1800 },
  FLASH: { id: 'FLASH', label: 'FLASH', perLife: 2, fuse: 1500 },
  SMOKE: { id: 'SMOKE', label: 'SMOKE', perLife: 1, fuse: 900 },
};
export const SHIRTS = { VERMELHO: 0xD8342C, AZUL: 0x2F62D9, VERDE: 0x2FA24A, AMARELO: 0xF2C230, BRANCO: 0xEDEDED, PRETO: 0x26262B };
export const R = { version: 1, maxPlayers: 6, maxHp: 100, killsToWin: 10, matchMs: 300000, respawnMs: 4000, protectMs: 2000, smokeMs: 9000, heDamage: 95, flashFull: 3200, flashWeak: 900, reconnectMs: 45000 };
const ZONES = { CABECA: 2.5, CORPO: 1, PERNA: 0.7 };
export const damageAt = (w, z) => Math.floor(w.damage * ZONES[z] + 1e-9);
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
export const cleanName = s => String(s ?? '').replace(/[\t\r\n;,]/g, ' ').trim().slice(0, 12).trim() || 'Jogador';
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const perLife = () => Object.fromEntries(Object.values(NADES).map(n => [n.id, n.perLife]));

/** A partida em si, no celular de quem criou a sala. Recebe o relógio de fora para ser testável. */
export class Match {
  constructor(emit) { this.emit = emit; this.players = []; this.nextId = 1; this.phase = 'LOBBY'; this.endsAt = 0; this.winner = 0; }
  get hostId() { return this.players[0]?.id ?? 0; }
  p(id) { return this.players.find(x => x.id === id); }
  join(h, now) {
    if (h.v !== R.version) return { no: 'Versões diferentes do jogo. Recarregue a página nos dois celulares.' };
    const token = String(h.token ?? '').slice(0, 64); if (!token) return { no: 'Não consegui entrar' };
    const o = this.players.find(x => x.token === token);
    if (o) { o.online = true; o.name = cleanName(h.name); return { id: o.id }; }
    if (this.players.length >= R.maxPlayers) return { no: 'Sala cheia' };
    const used = this.players.map(x => x.shirt), want = has(SHIRTS, h.shirt) ? h.shirt : 'AZUL';
    const p = { id: this.nextId++, name: cleanName(h.name), shirt: used.includes(want) ? Object.keys(SHIRTS).find(s => !used.includes(s)) : want, token, kills: 0, deaths: 0, respawnAt: 0, protectUntil: this.phase === 'JOGANDO' ? now + R.protectMs : 0, smokeUntil: 0, online: true, offlineAt: 0, next: {}, blastFrom: 0, blastUntil: 0 };
    this.refill(p); this.players.push(p); return { id: p.id };
  }
  refill(p) { p.hp = R.maxHp; p.nades = perLife(); }
  disconnected(id, now) { const p = this.p(id); if (p) { p.online = false; p.offlineAt = now; } }
  leave(id) { this.players = this.players.filter(x => x.id !== id); }
  handle(id, m, now) {
    const p = this.p(id); if (!p) return;
    const live = this.phase === 'JOGANDO';
    if (m.t === 'shirt') { if (!live && has(SHIRTS, m.shirt) && !this.players.some(x => x.shirt === m.shirt)) p.shirt = m.shirt; }
    else if (m.t === 'start') { if (id === this.hostId && !live && this.players.filter(x => x.online).length >= 2) this.start(now); }
    else if (m.t === 'shot') { if (live && p.hp > 0 && has(WEAPONS, m.weapon) && has(ZONES, m.zone)) this.shot(p, WEAPONS[m.weapon], m.target, m.zone, now); }
    else if (m.t === 'throw') { if (live && p.hp > 0 && has(NADES, m.nade) && p.nades[m.nade] > 0) this.toss(p, NADES[m.nade], now); }
    else if (m.t === 'blast') { if (live && now >= p.blastFrom && now <= p.blastUntil && Array.isArray(m.hits)) this.blast(p, m.hits, now); }
  }
  start(now) {
    this.phase = 'JOGANDO'; this.endsAt = now + R.matchMs; this.winner = 0;
    for (const p of this.players) { this.refill(p); Object.assign(p, { kills: 0, deaths: 0, respawnAt: 0, smokeUntil: 0, blastUntil: 0, protectUntil: now + R.protectMs }); }
  }
  shot(p, w, target, zone, now) {
    const next = p.next[w.id] ?? 0; if (now + 5 * w.interval < next) return; // folga: os tiros esperam a prova da câmera e chegam aglomerados
    p.next[w.id] = Math.max(next, now) + w.interval * 0.9; p.protectUntil = 0; this.emit({ t: 'shotfx', from: p.id, weapon: w.id });
    const v = this.p(target); if (v) this.hurt(p, v, damageAt(w, zone), zone, w.id, now);
  }
  toss(p, n, now) {
    p.nades[n.id]--;
    if (n.id === 'SMOKE') p.smokeUntil = now + n.fuse + R.smokeMs;
    if (n.id === 'EXPLOSIVA') { p.blastFrom = now + n.fuse - 500; p.blastUntil = now + n.fuse + 2500; }
    this.emit({ t: 'nade', from: p.id, nade: n.id });
  }
  blast(p, hits, now) {
    p.blastUntil = 0; const seen = new Set();
    for (const h of hits.slice(0, R.maxPlayers)) {
      if (!Array.isArray(h) || seen.has(h[0])) continue; seen.add(h[0]);
      const v = this.p(h[0]), d = Math.floor(R.heDamage * clamp(Number(h[1]) || 0, 0, 100) / 100); if (v && d > 0) this.hurt(p, v, d, 'CORPO', 'GRANADA', now);
    }
  }
  hurt(p, v, d, zone, how, now) {
    if (this.phase !== 'JOGANDO' || p === v || v.hp <= 0 || !v.online || now < v.protectUntil) return;
    v.hp = Math.max(0, v.hp - d); this.emit({ t: 'hit', from: p.id, to: v.id, damage: d, zone, hp: v.hp });
    if (v.hp > 0) return;
    p.kills++; v.deaths++; v.respawnAt = now + R.respawnMs; v.smokeUntil = 0; this.emit({ t: 'kill', from: p.id, to: v.id, how, head: zone === 'CABECA' });
    if (p.kills >= R.killsToWin) this.finish();
  }
  finish() { this.phase = 'FIM'; const [a, b] = [...this.players].sort(byScore); this.winner = !a || (b && a.kills === b.kills && a.deaths === b.deaths) ? 0 : a.id; }
  tick(now) {
    this.players = this.players.filter(p => p.online || now - p.offlineAt <= R.reconnectMs);
    if (this.phase !== 'JOGANDO') return;
    for (const p of this.players) if (p.hp <= 0 && now >= p.respawnAt) { this.refill(p); p.protectUntil = now + R.protectMs; }
    if (now >= this.endsAt || this.players.length < 2) this.finish();
  }
  state(now) {
    return { t: 'state', phase: this.phase, left: this.phase === 'JOGANDO' ? Math.max(0, this.endsAt - now) : 0, winner: this.winner, players: this.players.map(p => ({ id: p.id, name: p.name, shirt: p.shirt, hp: p.hp, kills: p.kills, deaths: p.deaths, respawn: p.hp <= 0 ? Math.max(0, p.respawnAt - now) : 0, safe: now < p.protectUntil, smoke: Math.max(0, p.smokeUntil - now), online: p.online })) };
  }
}
export const byScore = (a, b) => b.kills - a.kills || a.deaths - b.deaths;

// ---------- mira. Pessoa = {l,t,r,b} de 0 a 1 na imagem ----------
export const headPart = (p, asp) => clamp(0.14 + (2.6 - (p.b - p.t) / ((p.r - p.l) * asp)) * 0.11, 0.14, 0.34);
export function zoneAt(p, x, y, asp) {
  const w = p.r - p.l, h = p.b - p.t, mx = Math.max(w * 0.06, 0.008), my = h * 0.03;
  if (x < p.l - mx || x > p.r + mx || y < p.t - my || y > p.b + my) return null;
  const v = (y - p.t) / h;
  if (v < headPart(p, asp)) return Math.abs(x - (p.l + p.r) / 2) < w * 0.27 ? 'CABECA' : null;
  return h / (w * asp) > 1.7 && v > 0.55 ? 'PERNA' : 'CORPO';
}
export function iou(a, b) {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w <= 0 || h <= 0) return 0;
  return w * h / ((a.r - a.l) * (a.b - a.t) + (b.r - b.l) * (b.b - b.t) - w * h);
}
export const blastPower = deg => Math.floor(clamp(1 - deg / 14, 0, 1) * 100);
export const wrap = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---------- quem é quem pela camiseta ----------
export function hsv(c) {
  const r = (c >> 16 & 255) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  const h = d === 0 ? 0 : mx === r ? 60 * (((g - b) / d + 6) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return [h, mx === 0 ? 0 : d / mx, mx];
}
function shirtDistance(rgb, shirt) {
  const [h, s, v] = hsv(rgb), c01 = x => clamp(x, 0, 1), col = c01((s - 0.18) / 0.25) * c01((v - 0.12) / 0.15);
  if (shirt === 'BRANCO') return Math.hypot(col, c01((0.75 - v) / 0.4));
  if (shirt === 'PRETO') return Math.hypot(col * 0.8, c01((v - 0.22) / 0.35));
  const d = Math.abs(h - hsv(SHIRTS[shirt])[0]); return Math.hypot(Math.min(Math.min(d, 360 - d) / 60, 1.2), 1 - col);
}
/** Com um só adversário é ele; com mais, o de camiseta mais parecida. Corpo de eliminado não conta como outro jogador. */
export function whoIs(rgb, rivals) {
  let r = null;
  if (rivals.length <= 1) r = rivals[0] ?? null;
  else if (rgb >= 0) { const s = rivals.map(p => [p, shirtDistance(rgb, p.shirt)]).sort((a, b) => a[1] - b[1]); if (s[0][1] < 0.75 && s[1][1] - s[0][1] > 0.08) r = s[0][0]; }
  return r && r.hp > 0 && r.online ? r : null;
}
export const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => CODE_ABC[b & 31]).join('');
export function readCode(s) { const m = String(s).toUpperCase().trim(), c = (m.includes('#') ? m.split('#').pop() : m).replace(/[^A-Z0-9]/g, ''); return c.length === 5 && [...c].every(x => CODE_ABC.includes(x)) ? c : null; }
