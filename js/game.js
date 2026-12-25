// Tela de jogo: arma, mira, botões, granadas e avisos por cima da câmera. session nula = treino.
import { WEAPONS, NADES, SHIRTS, R, damageAt, zoneAt, blastPower, wrap, clamp, byScore } from './core.js';
import { play, buzz } from './sfx.js';
import { Who } from './who.js';
const now = () => performance.now(), rnd = (a, b) => a + Math.random() * (b - a), hex = c => '#' + c.toString(16).padStart(6, '0');
const rgba = (c, a) => `rgba(${c >> 16 & 255},${c >> 8 & 255},${c & 255},${clamp(a, 0, 1)})`;
const tint = c => { const m = v => v + ((255 - v) * 0.45 | 0); return m(c >> 16 & 255) << 16 | m(c >> 8 & 255) << 8 | m(c & 255); };
const seeded = s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x6D2B79F5 | 0, ((s ^ s >>> 13) >>> 0) / 4294967296);
const img = n => { const i = new Image(); i.src = `img/${n}.png`; return i; };
// posições medidas na arte de 1280x720 (ver tools/arte.py)
const GUNS = { FUZIL: { b: img('fuzil'), no: img('fuzil_sem'), x: 625, y: 373, w: 592, h: 437, mx: 781, my: 455 }, PISTOLA: { b: img('pistola'), no: img('pistola'), x: 712, y: 428, w: 451, h: 382, mx: 806, my: 483 } };
const NIMG = { EXPLOSIVA: img('nade_explosiva'), FLASH: img('nade_flash'), SMOKE: img('nade_smoke') }, PUFF = img('fumaca');
const WHITE = '#fff', YELLOW = '#FFD640', SOFT = '#C9D2E0', RED = '#FF6B5E', DARK = 'rgba(20,26,38,.6)';

export class Game {
  constructor(canvas, eyes, motion, session, torch, onZoom, onExit) {
    Object.assign(this, { canvas, eyes, motion, session, torch, onZoom, onExit }); this.c = canvas.getContext('2d'); this.rects = {}; this.owner = new Map(); this.zoom = 1;
    this.pending = []; this.net = new Who(this); eyes.onSeen = () => this.confirm();
    this.rearm(); this.spread = 0; this.kick = 0; this.swayX = 0; this.swayY = 0; this.lastYaw = 0; this.lastPitch = 0; this.flashGun = -1e4; this.swapAt = -1e4; this.nextFire = 0; this.wasAlive = true; this.lastPhase = session ? null : 'JOGANDO'; this.killedBy = ''; this.linkUp = true;
    this.feed = []; this.nums = []; this.booms = []; this.clouds = new Map(); this.hitAt = -1e4; this.hurtAt = -1e4; this.shake = 0; this.blindMs = 0; this.alertUntil = 0; this.bannerUntil = 0;
    this.dummy = 100; this.dummyBack = 0; this.tKills = 0; this.tShots = 0; this.tHits = 0; this.frameMs = 16; this.low = false; this.lowSince = 0; this.last = 0; this.seen = []; this.key = false;
    this.ev = { pointerdown: e => this.down(e), pointerup: e => this.owner.delete(e.pointerId), pointercancel: e => this.owner.delete(e.pointerId), touchstart: e => e.preventDefault(), contextmenu: e => e.preventDefault() };
    for (const k in this.ev) canvas.addEventListener(k, this.ev[k], { passive: false }); this.onSize = () => this.resize(); addEventListener('resize', this.onSize); window.visualViewport?.addEventListener('resize', this.onSize); this.resize();
    const loop = () => { if (this.dead) return; this.raf = requestAnimationFrame(loop); const t = now(); if (this.low && t - this.last < 28) return; this.draw(t); }; loop();
  }
  stop() { this.dead = true; this.eyes.onSeen = null; cancelAnimationFrame(this.raf); removeEventListener('resize', this.onSize); window.visualViewport?.removeEventListener('resize', this.onSize); for (const k in this.ev) this.canvas.removeEventListener(k, this.ev[k]); }
  rearm() { this.weapon = 'FUZIL'; this.mag = {}; this.res = {}; this.nades = {}; for (const w of Object.values(WEAPONS)) { this.mag[w.id] = w.mag; this.res[w.id] = w.reserve; } for (const n of Object.values(NADES)) this.nades[n.id] = n.perLife; this.reloadEnd = 0; this.blindMs = 0; this.spread = 0; this.thrown = (this.thrown ?? []).filter(g => !g.mine); }
  resize() {
    const cv = this.canvas, W = this.W = cv.clientWidth, H = this.H = cv.clientHeight, k = this.k = Math.min(devicePixelRatio || 1, this.low ? 1 : 2); const cw = Math.round(W * k), ch = Math.round(H * k); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; this.last = 0; } this.S = H / 720; // mudar o tamanho apaga a tela: redesenha já no próximo quadro
    const cs = getComputedStyle(document.documentElement), pad = s => parseFloat(cs.getPropertyValue(s)) || 0; this.padL = pad('--sl'); this.padR = pad('--sr');
    const u = Math.min(1, H / 340, W / 640); document.documentElement.style.setProperty('--u', u); const l = this.padL, r = W - this.padR, put = (b, x, y, w, h = w) => { this.rects[b] = { l: x - w * u / 2, t: y - h * u / 2, r: x + w * u / 2, b: y + h * u / 2, x, y, w: w * u }; };
    put('fogo', r - 74 * u, H - 148 * u, 100); put('troca', r - 52 * u, H - 50 * u, 72, 56); put('recarrega', r - 132 * u, H - 50 * u, 60, 56); put('mira', r - 52 * u, H - 240 * u, 60);
    put('EXPLOSIVA', l + 48 * u, H - 250 * u, 60); put('FLASH', l + 48 * u, H - 182 * u, 60); put('SMOKE', l + 48 * u, H - 114 * u, 60); put('fogo2', l + 132 * u, H - 148 * u, 80); put('sair', l + 40 * u, 30 * u, 44, 40); put('denovo', W / 2 - 100 * u, H - 50 * u, 180, 54); put('fechar', W / 2 + 100 * u, H - 50 * u, 180, 54);
  }
  get me() { return this.session?.state?.players.find(p => p.id === this.session.me); }
  get rivals() { return this.session?.state?.players.filter(p => p.id !== this.session.me) ?? []; }
  get playing() { return !this.session || this.session.state?.phase === 'JOGANDO'; }
  get ready() { return this.playing && !this.session?.state.wait; }
  get alive() { return !this.session || (this.me ? this.me.hp > 0 : true); }
  get ended() { return this.session?.state?.phase === 'FIM'; }

  // ---------- toque ----------
  down(e) {
    e.preventDefault(); const q = this.canvas.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top, end = this.ended, vis = b => b === 'denovo' ? end && this.session.isHost : b === 'fechar' ? end : !end;
    const b = Object.keys(this.rects).find(n => { const r = this.rects[n]; return vis(n) && x > r.l - 6 && x < r.r + 6 && y > r.t - 6 && y < r.b + 6; }); if (!b) return; this.owner.set(e.pointerId, b);
    if (b === 'fogo' || b === 'fogo2') this.fire(); else if (b === 'recarrega') this.reload(); else if (NADES[b]) this.toss(b);
    else if (b === 'troca') { if (this.alive) { this.weapon = this.weapon === 'FUZIL' ? 'PISTOLA' : 'FUZIL'; this.reloadEnd = 0; this.swapAt = now(); this.nextFire = now() + 280; play('troca'); } }
    else if (b === 'mira') { this.zoom = this.zoom === 1 ? 2 : 1; this.onZoom(this.zoom); play('troca', 0.5, 1.4); } else if (b === 'denovo') this.session.send({ t: 'start' }); else { this.owner.clear(); this.onExit(); }
  }
  get held() { for (const b of this.owner.values()) if (b === 'fogo' || b === 'fogo2') return true; return false; }

  // ---------- armas ----------
  reload() { const w = WEAPONS[this.weapon]; if (!this.alive || !this.playing || this.reloadEnd || this.mag[w.id] === w.mag || !this.res[w.id]) return; this.reloadEnd = now() + w.reload; play('recarga', 1, w.id === 'FUZIL' ? 0.85 : 1.15); }
  fire() {
    const t = now(), w = WEAPONS[this.weapon], rifle = w.id === 'FUZIL'; if (!this.alive || !this.ready || this.reloadEnd || t < this.nextFire) return;
    if (!this.mag[w.id]) { this.nextFire = t + 300; play('vazio'); this.reload(); return; }
    this.mag[w.id]--; this.nextFire = t + w.interval; this.flashGun = t; play(rifle ? 'tiro_fuzil' : 'tiro_pistola', 0.9, rnd(0.96, 1.04));
    this.seen = this.eyes.now(); const a = rnd(0, 6.283), d = this.spread * Math.random() * this.H * 0.05, x = this.W / 2 + Math.cos(a) * d, y = this.H / 2 + Math.sin(a) * d;
    this.kick = Math.min(1.4, this.kick + (rifle ? 0.55 : 0.9)); this.spread = Math.min(1, this.spread + (rifle ? 0.16 : 0.3));
    this.pending.push({ w, t, x: (x - this.W / 2) / this.dW + 0.5, y: (y - this.H / 2) / this.dH + 0.5, yaw: this.motion.yaw, pitch: this.motion.pitch, tries: 0 }); this.confirm(true);
    if (!this.mag[w.id]) this.reload();
  }
  /** O tiro só acerta se a pessoa aparece numa imagem do momento do disparo: não atravessa parede nem câmera tampada. */
  confirm(early) {
    const at = this.eyes.shotAt ?? -1e9; this.pending = this.pending.filter(s => {
      if (s.hit) return true;
      if (at < s.t - 150 || early && at < s.t && !this.eyes.proof(s).length) return true;
      let best = null; for (const p of this.eyes.proof(s)) { const m = (p.r - p.l) * Math.min(0.45, 0.1 + Math.abs(at - s.t) / 1000), z = zoneAt(p, s.x, s.y, this.eyes.aspect) ?? zoneAt({ ...p, l: p.l - m, r: p.r + m }, s.x, s.y, this.eyes.aspect); if (z && (!best || p.b - p.t > best.p.b - best.p.t)) best = { p, zone: z }; }
      if (best) { if (this.session && this.unknown(best.p)) { s.hit = best; return true; } this.land(s.w, best); return false; } // acertou alguém ainda sem nome: espera um instante para saber quem é
      if (at >= s.t && ++s.tries >= 2) { this.land(s.w, null); return false; } return true;
    });
  }
  land(w, hit) { if (this.session) this.session.send({ t: 'shot', weapon: w.id, target: hit ? hit.guess ?? this.who(hit.p)?.id ?? 0 : 0, zone: hit?.zone ?? 'CORPO' }); else { this.tShots++; if (hit) { this.tHits++; this.hurtDummy(damageAt(w, hit.zone), hit.zone === 'CABECA'); } } }
  hurtDummy(d, head) { if (d <= 0 || now() < this.dummyBack) return; this.dummy -= d; const dead = this.dummy <= 0; this.showHit(d, head, dead); if (dead) { this.tKills++; this.dummy = 100; this.dummyBack = now() + 1200; play('eliminou'); } }
  showHit(d, head, dead) { this.hitAt = now(); this.hitHead = head; this.hitKill = dead; this.nums.push({ s: String(d), c: head ? 0xFFD640 : 0xFFFFFF, t: now(), dx: rnd(-30, 30) }); if (this.nums.length > 6) this.nums.shift(); play(head ? 'cabeca' : 'acerto'); }
  who(p) { const rv = this.rivals, r = rv.length === 1 ? rv[0] : rv.find(x => x.id === p.tag.id); return r && r.hp > 0 && r.online ? r : null; }
  unknown(p) { return this.rivals.length > 1 && !p.tag.id; }
  // imagem da câmera (0..1) -> tela, igual ao object-fit: cover do vídeo, com o zoom
  get dW() { return Math.max(this.W, this.H * this.eyes.aspect) * this.zoom; }
  get dH() { return this.dW / this.eyes.aspect; }
  sx(x) { return (x - 0.5) * this.dW + this.W / 2; } sy(y) { return (y - 0.5) * this.dH + this.H / 2; }
  aim(x, y) { const nx = (x - this.W / 2) / this.dW + 0.5, ny = (y - this.H / 2) / this.dH + 0.5; let best = null; for (const p of this.seen) { const z = zoneAt(p, nx, ny, this.eyes.aspect); if (z && (!best || p.b - p.t > best.p.b - best.p.t)) best = { p, zone: z }; } return best; }
  get ppr() { return this.eyes.focal * this.dW; }
  wx(yaw) { return this.W / 2 + wrap(yaw - this.motion.yaw) * Math.cos(this.motion.pitch) * this.ppr; } wy(p) { return this.H / 2 - (p - this.motion.pitch) * this.ppr; }

  // ---------- granadas ----------
  thrownNow(n, mine) { this.thrown.push({ n, mine, t: now(), yaw: this.motion.yaw, pitch: this.motion.pitch }); }
  toss(n) { if (!this.alive || !this.ready || this.nades[n] <= 0) return; this.nades[n]--; play('pino'); this.session ? this.session.send({ t: 'throw', nade: n }) : this.thrownNow(n, true); }
  nadeStep(t) {
    const go = this.thrown.filter(g => t - g.t >= NADES[g.n].fuse); if (go.length) this.thrown = this.thrown.filter(g => !go.includes(g));
    for (const g of go) {
      if (g.n === 'EXPLOSIVA') {
        play('explosao', g.mine ? 1 : 0.8); this.shake = g.mine ? 0.5 : 0.9; if (!g.mine) continue;
        this.booms.push({ t, yaw: g.yaw, pitch: g.pitch, seed: Math.random() * 1e9 | 0 }); const x = this.wx(g.yaw), y = this.wy(g.pitch), hits = [];
        for (const p of this.seen) { const dx = Math.max(0, this.sx(p.l) - x, x - this.sx(p.r)), dy = Math.max(0, this.sy(p.t) - y, y - this.sy(p.b)), c = blastPower(Math.hypot(dx, dy) / this.ppr * 180 / Math.PI); if (!this.session) this.hurtDummy(Math.floor(R.heDamage * c / 100), false); else if (c > 0) { const r = this.who(p); if (r) hits.push([r.id, c]); } }
        if (hits.length) this.session.send({ t: 'blast', hits });
      } else if (g.n === 'FLASH') { play('flash', g.mine ? 0.5 : 1); if (g.mine && this.torch.ok) this.torch.pulse(260).then(() => setTimeout(() => this.torch.pulse(160), 120)); if (g.mine) this.booms.push({ t, yaw: g.yaw, pitch: g.pitch, seed: 1, white: true }); else if (this.alive) { this.blindFrom = t; this.blindMs = this.seen.length ? R.flashFull : R.flashWeak; } }
      else { play('fumaca_som'); if (!this.session) this.clouds.set(-1, { yaw: g.yaw, pitch: g.pitch, h: this.H * 0.45, until: t + R.smokeMs }); }
    }
    this.booms = this.booms.filter(b => t - b.t < 900);
  }

  // ---------- avisos da rede ----------
  onEvent(m) {
    const me = this.session.me, t = now(), name = i => this.session.state?.players.find(p => p.id === i)?.name ?? '?';
    if (m.t === 'shotfx') { if (m.from !== me) play('tiro_longe', 0.55); }
    else if (m.t === 'hit') { if (m.from === me) this.showHit(m.damage, m.zone === 'CABECA', m.hp === 0); if (m.to === me) { this.hurtAt = t; this.shake = Math.max(this.shake, 0.35 + m.damage / 100); play('dor'); buzz(m.hp === 0 ? 400 : 90); } }
    else if (m.t === 'kill') {
      this.feed.push({ s: `${name(m.from)}  [${m.how}${m.head ? ' · CABEÇA' : ''}]  ${name(m.to)}`, mine: m.from === me || m.to === me, t }); if (this.feed.length > 4) this.feed.shift();
      if (m.from === me) { play('eliminou'); this.say(`${m.head ? 'NA CABEÇA! ' : ''}${name(m.to)} ELIMINADO`, 1600); } if (m.to === me) { this.killedBy = name(m.from); play('morte'); }
    } else if (m.t === 'nade' && NADES[m.nade]) { const mine = m.from === me; this.thrownNow(m.nade, mine); if (!mine && this.alive && m.nade !== 'SMOKE') { this.alert = m.nade === 'FLASH' ? 'FLASH! VIRE A CÂMERA!' : 'GRANADA! SE MEXA!'; this.alertUntil = t + NADES[m.nade].fuse; play('alerta'); buzz(60); } }
  }
  say(s, ms) { this.banner = s; this.bannerUntil = now() + ms; }
  onState(s) {
    const live = this.alive; if (s.phase === 'JOGANDO' && this.lastPhase !== 'JOGANDO') { this.rearm(); if (!s.wait) { this.say('VALENDO!', 1500); play('inicio'); } this.feed = []; } else if (live && !this.wasAlive) { this.rearm(); this.say('DE VOLTA!', 900); }
    if (s.phase === 'FIM' && this.lastPhase === 'JOGANDO') { play('inicio', 1, 0.7); this.owner.clear(); } this.wasAlive = live; this.lastPhase = s.phase;
  }

  // ---------- desenho ----------
  rect(l, t, r, b, col) { this.c.fillStyle = col; this.c.fillRect(l, t, r - l, b - t); }
  text(s, x, y, size, col, al = 'left', a = 1) { const c = this.c, o = Math.max(1, size * 0.07); c.font = `${size}px Jersey, monospace`; c.textAlign = al; c.globalAlpha = a * 0.7; c.fillStyle = '#000'; c.fillText(s, x + o, y + o); c.globalAlpha = a; c.fillStyle = col; c.fillText(s, x, y); c.globalAlpha = 1; }
  draw(t) {
    const { c, S, W, H } = this, dt = this.last ? clamp(t - this.last, 1, 100) : 16; this.last = t; this.eyes.step(t); this.seen = this.eyes.now(); this.step(t, dt / 1000);
    c.setTransform(this.k, 0, 0, this.k, 0, 0); c.clearRect(0, 0, W, H); c.save(); if (this.shake > 0.01) c.translate(rnd(-0.5, 0.5) * this.shake * 26 * S, rnd(-0.5, 0.5) * this.shake * 26 * S);
    this.people(t); this.smoke(t); this.flying(t); this.explosions(t); const on = this.alive && this.playing; if (on) this.gun(t); c.restore(); if (on) { this.cross(t); this.numbers(t); } this.edges(t); this.blind(t); this.hud(t);
    this.frameMs = this.frameMs * 0.95 + dt * 0.05; if (!this.low) { if (this.frameMs > 27) { this.lowSince ||= t; if (t - this.lowSince > 2500) { this.low = true; this.resize(); } } else this.lowSince = 0; }
  }
  step(t, dt) {
    this.pending = this.pending.filter(s => { if (s.hit ? this.unknown(s.hit.p) && t - s.t < 700 : t - s.t < 900) return true; if (s.hit && this.unknown(s.hit.p)) s.hit.guess = this.net.guess(s.hit.p); this.land(s.w, s.hit ?? null); return false; });
    const w = WEAPONS[this.weapon]; if (this.reloadEnd && t >= this.reloadEnd) { const n = Math.min(w.mag - this.mag[w.id], this.res[w.id]); this.mag[w.id] += n; this.res[w.id] = this.session ? this.res[w.id] - n : w.reserve; this.reloadEnd = 0; }
    if (this.held && w.auto) this.fire(); this.kick *= Math.exp(-dt * 11); this.spread = Math.max(0, this.spread - dt * (t - this.flashGun < 220 ? 0.25 : 2.6)); this.shake *= Math.exp(-dt * 6);
    const m = this.motion, dy = wrap(m.yaw - this.lastYaw), dp = m.pitch - this.lastPitch; this.lastYaw = m.yaw; this.lastPitch = m.pitch; this.swayX = clamp(this.swayX - dy * 260, -45, 45) * Math.exp(-dt * 8); this.swayY = clamp(this.swayY + dp * 260, -30, 30) * Math.exp(-dt * 8); this.nadeStep(t); if (this.session && this.playing) { const w = this.session.state.wait; if (this.waiting && !w) { this.net.align(); this.say('VALENDO!', 1500); play('inicio'); } this.waiting = w > 0; if (!w) this.net.step(t); }
    if (!this.session && !this.thrown.length && Object.values(this.nades).every(n => !n)) for (const n of Object.values(NADES)) this.nades[n.id] = n.perLife;
  }
  people(t) {
    const S = this.S, m = this.motion;
    for (const p of this.seen) {
      const r = this.session ? this.who(p) : null, l = this.sx(p.l), tp = this.sy(p.t), rr = this.sx(p.r), b = this.sy(p.b);
      if (r && r.smoke > 0) { this.clouds.set(r.id, { yaw: m.yaw + ((l + rr) / 2 - this.W / 2) / this.ppr / Math.max(0.3, Math.cos(m.pitch)), pitch: m.pitch - ((tp + b) / 2 - this.H / 2) / this.ppr, h: Math.max(b - tp, (rr - l) * 1.2), until: t + Math.min(r.smoke, 1500) }); continue; }
      const c = r ? tint(SHIRTS[r.shirt]) : 0xFFFFFF, col = rgba(c, 0.75), s = Math.min(rr - l, b - tp) * 0.16, th = 4 * S;
      for (const [x, d] of [[l, 1], [rr, -1]]) for (const [y, e] of [[tp, 1], [b, -1]]) { this.rect(Math.min(x, x + s * d), Math.min(y, y + th * e), Math.max(x, x + s * d), Math.max(y, y + th * e), col); this.rect(Math.min(x, x + th * d), Math.min(y, y + s * e), Math.max(x, x + th * d), Math.max(y, y + s * e), col); }
      const n = r?.name ?? (!this.session ? 'ALVO' : this.unknown(p) ? '?' : null); if (n) { const q = (l + rr) / 2, y = Math.max(tp - 6 * S, 134 * S); this.text(n, q, y - 4 * S, 26 * S, hex(c), 'center'); if (!this.session) { const h = 50 * S; this.rect(q - h, y, q + h, y + 6 * S, 'rgba(0,0,0,.6)'); this.rect(q - h, y, q - h + 2 * h * this.dummy / 100, y + 6 * S, '#5ED16A'); } }
    }
    for (const r of this.rivals) { const k = this.clouds.get(r.id); if (k && r.smoke > 0) k.until = Math.max(k.until, t + 400); }
  }
  smoke(t) {
    const c = this.c; c.imageSmoothingEnabled = false;
    for (const [id, k] of this.clouds) { if (t > k.until) { this.clouds.delete(id); continue; } c.globalAlpha = Math.min(1, (k.until - t) / 600); const x = this.wx(k.yaw), y = this.wy(k.pitch);
      for (let i = 0; i < (this.low ? 6 : 11); i++) { const a = i * 2.4 + t / 4200, d = i ? k.h * (0.18 + 0.3 * (i * 37 % 10) / 10) : 0, s = k.h * (0.62 + 0.06 * Math.sin(t / 700 + i)); if (PUFF.naturalWidth) c.drawImage(PUFF, x + Math.cos(a) * d * 0.8 - s, y + Math.sin(a) * d - s, s * 2, s * 2); } }
    c.globalAlpha = 1; c.imageSmoothingEnabled = true;
  }
  flying(t) { const { c, S, W, H } = this; for (const g of this.thrown) if (g.mine) { const f = Math.min(1, (t - g.t) / 650), e = 1 - (1 - f) ** 2, x = W * 0.56 + (this.wx(g.yaw) - W * 0.56) * e, y = H * 0.95 + (this.wy(g.pitch) - H * 0.95) * e - Math.sin(f * Math.PI) * H * 0.16, s = (150 - 112 * e) * S; c.save(); c.translate(x, y); c.rotate(f * 9.4); c.drawImage(NIMG[g.n], -s / 2, -s / 2, s, s); c.restore(); } }
  explosions(t) {
    for (const b of this.booms) { const k = (t - b.t) / 900, x = this.wx(b.yaw), y = this.wy(b.pitch), o = 1 - (1 - k) ** 2, r = seeded(b.seed); r();
      for (let i = 0; i < (this.low ? 18 : 42); i++) { const a = r() * 6.283, d = (0.25 + r()) * o * this.H * (b.white ? 0.16 : 0.3), s = (26 + r() * 50) * this.S * (1 - k * 0.8) * (b.white ? 0.5 : 1), h = k + r() * 0.25, q = b.white ? 0xFFFFFF : h < 0.2 ? 0xFFF3B0 : h < 0.42 ? 0xFFB02E : h < 0.65 ? 0xE2521D : 0x4A4644, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d - k * 30 * this.S; this.rect(px - s, py - s, px + s, py + s, rgba(q, 1 - k)); } }
  }
  gun(t) {
    const { c, S, W, H, kick } = this, g = GUNS[this.weapon], rel = this.reloadEnd ? 1 - (this.reloadEnd - t) / WEAPONS[this.weapon].reload : -1, dip = rel >= 0 ? Math.sin(Math.min(1, Math.min(rel, 1 - rel) * 5) * Math.PI / 2) : 0, sw = clamp(1 - (t - this.swapAt) / 280, 0, 1);
    const ox = (W / S - 1280) / 2 * 0.55 + this.swayX + kick * 6 + dip * 30, oy = this.swayY + Math.sin(t / 900) * 4 + kick * 20 + dip * 95 + sw * sw * 330 + (this.zoom > 1 ? 50 : 0);
    c.save(); c.translate(W / 2 + (g.x - 640 + ox) * S, H / 2 + (g.y - 360 + oy) * S); c.scale(S, S); c.translate(g.w * 0.8, g.h); c.rotate((-kick * 2.2 + dip * 9) * Math.PI / 180); c.translate(-g.w * 0.8, -g.h); const z = 1 + kick * 0.035; c.translate(g.w, g.h); c.scale(z, z); c.translate(-g.w, -g.h);
    if (t - this.flashGun < 55) { const mx = g.mx - g.x, my = g.my - g.y, r = seeded(this.flashGun | 0); r(); for (const [s, q] of [[46, 'rgba(255,154,46,.8)'], [30, YELLOW], [15, WHITE]]) { this.rect(mx - s, my - s * 0.45, mx + s, my + s * 0.45, q); this.rect(mx - s * 0.45, my - s, mx + s * 0.45, my + s, q); } for (let i = 0; i < 5; i++) { const a = r() * 6.28, d = 40 + r() * 40, x = mx + Math.cos(a) * d, y = my + Math.sin(a) * d; this.rect(x - 4, y - 4, x + 4, y + 4, YELLOW); } }
    const b = rel > 0.15 && rel < 0.62 ? g.no : g.b; if (b.naturalWidth) c.drawImage(b, 0, 0); c.restore();
  }
  cross(t) {
    const { c, S, W, H } = this, on = !!this.aim(W / 2, H / 2), gap = (9 + this.spread * 34) * S, len = 17 * S, th = Math.max(1, 2.4 * S), x = W / 2, y = H / 2;
    for (const o of [1, 0]) { const e = o ? 1.5 * S : 0, q = o ? 'rgba(0,0,0,.7)' : on ? '#FF4B3E' : '#8CFF6A'; this.rect(x - gap - len - e, y - th - e, x - gap + e, y + th + e, q); this.rect(x + gap - e, y - th - e, x + gap + len + e, y + th + e, q); this.rect(x - th - e, y - gap - len - e, x + th + e, y - gap + e, q); this.rect(x - th - e, y + gap - e, x + th + e, y + gap + len + e, q); this.rect(x - th - e, y - th - e, x + th + e, y + th + e, q); }
    const k = (t - this.hitAt) / 260; if (k < 1) { const q = rgba(this.hitKill ? 0xFF4B3E : this.hitHead ? 0xFFD640 : 0xFFFFFF, 1 - k), a = (22 + k * 10) * S, l = 22 * S, h = 3 * S; c.save(); c.translate(x, y); c.rotate(Math.PI / 4); for (let i = 0; i < 4; i++) { this.rect(a, -h, a + l, h, q); c.rotate(Math.PI / 2); } c.restore(); }
    if (this.reloadEnd) { const h = 70 * S, k2 = 1 - (this.reloadEnd - t) / WEAPONS[this.weapon].reload; this.rect(x - h, y + 60 * S, x + h, y + 70 * S, 'rgba(0,0,0,.6)'); this.rect(x - h, y + 60 * S, x - h + 2 * h * k2, y + 70 * S, YELLOW); this.text('RECARREGANDO', x, y + 100 * S, 26 * S, WHITE, 'center'); }
  }
  numbers(t) { this.nums = this.nums.filter(n => t - n.t < 800); for (const n of this.nums) { const k = (t - n.t) / 800; this.text(n.s, this.W / 2 + (70 + n.dx) * this.S, this.H / 2 - (40 + 90 * k) * this.S, 48 * this.S, hex(n.c), 'center', 1 - k * k); } }
  edges(t) { const hp = this.me?.hp ?? 100, k = Math.max(clamp(1 - (t - this.hurtAt) / 700, 0, 1), hp > 0 && hp <= 25 ? 0.3 + 0.12 * Math.sin(t / 260) : 0), { W, H, S } = this; if (k <= 0) return; for (let i = 0; i < 4; i++) { const s = 26 * S, o = i * s, q = rgba(0xD8281E, k * (150 - i * 36) / 255); this.rect(o, o, W - o, o + s, q); this.rect(o, H - o - s, W - o, H - o, q); this.rect(o, o + s, o + s, H - o - s, q); this.rect(W - o - s, o + s, W - o, H - o - s, q); } }
  blind(t) { if (!this.blindMs) return; const k = (t - this.blindFrom) / this.blindMs; if (k >= 1) { this.blindMs = 0; return; } this.rect(0, 0, this.W, this.H, rgba(0xFFFFFF, (k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6) * (this.blindMs === R.flashFull ? 1 : 0.6))); }

  // ---------- interface ----------
  button(b, on = true, base = 0x1C2230) { const r = this.rects[b], d = [...this.owner.values()].includes(b), e = Math.max(2, 4 * this.S); this.rect(r.l, r.t, r.r, r.b, rgba(base, !on ? 0.33 : d ? 0.88 : 0.6)); this.rect(r.l, r.t, r.r, r.t + e, d ? 'rgba(0,0,0,.33)' : 'rgba(255,255,255,.33)'); this.rect(r.l, r.b - e, r.r, r.b, d ? 'rgba(255,255,255,.33)' : 'rgba(0,0,0,.47)'); return r; }
  label(b, s, size = 25, base) { const r = this.button(b, true, base); this.text(s, r.x, r.y + size * 0.33 * this.S, size * this.S, WHITE, 'center'); }
  hud(t) {
    const { S, W, H, c } = this, s = this.session?.state, me = this.me; if (s?.phase === 'FIM') { this.results(s); return; }
    const l = this.padL + 20 * S, r = W - this.padR - 20 * S, hp = me?.hp ?? 100, hy = H - 40 * S, bx = l + 92 * S, w = WEAPONS[this.weapon], x = W / 2;
    this.text(String(hp), l, hy + 14 * S, 58 * S, WHITE); this.rect(bx - 4 * S, hy - 18 * S, bx + 244 * S, hy + 10 * S, 'rgba(0,0,0,.63)'); for (let i = 0; i < 10; i++) if (hp > i * 10) this.rect(bx + i * 24 * S, hy - 14 * S, bx + (i * 24 + 21) * S, hy + 6 * S, hp > 50 ? '#5ED16A' : hp > 25 ? '#FFC23E' : '#FF4B3E');
    if (me && this.alive) { if (me.safe) this.text('PROTEGIDO', bx, hy - 28 * S, 26 * S, '#7FC8FF'); else if (me.smoke > 0) this.text(`SMOKE ${Math.ceil(me.smoke / 1000)}s`, bx, hy - 28 * S, 26 * S, WHITE); }
    const ax = this.rects.recarrega.l - 16 * S, by = this.rects.recarrega.b - 10 * S; this.text(String(this.res[w.id]), ax, by, 34 * S, SOFT, 'right'); this.text(String(this.mag[w.id]), ax - 58 * S, by, 64 * S, this.mag[w.id] <= w.mag / 4 ? RED : WHITE, 'right'); this.text(w.id, ax, by - 58 * S, 26 * S, YELLOW, 'right');
    for (const b of ['fogo', 'fogo2']) { const q = this.button(b, true, 0xB8321F), z = q.w * 0.26, h = q.w * 0.045; for (const [a, d] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]]) { const px = q.x + a * z * 0.7, py = q.y + d * z * 0.7, hw = a ? z * 0.3 : h, hh = d ? z * 0.3 : h; this.rect(px - hw, py - hh, px + hw, py + hh, WHITE); } }
    this.label('recarrega', 'RECAR.'); this.label('troca', w.id === 'FUZIL' ? 'PISTOLA' : 'FUZIL'); this.label('mira', this.zoom > 1 ? 'ZOOM 1x' : 'ZOOM 2x'); this.label('sair', 'SAIR');
    for (const n in NADES) { const q = this.nades[n], k = this.button(n, q > 0), m = k.w * 0.14; c.globalAlpha = q > 0 ? 1 : 0.28; if (NIMG[n].naturalWidth) c.drawImage(NIMG[n], k.l + m, k.t + m * 0.6, k.w - 2 * m, k.w - 2 * m); c.globalAlpha = 1; this.text(String(q), k.r - 7 * S, k.b - 8 * S, 30 * S, WHITE, 'right', q > 0 ? 1 : 0.5); }
    this.rect(x - 170 * S, 0, x + 170 * S, 58 * S, DARK);
    if (!this.session) { this.text('TREINO', x, 42 * S, 40 * S, WHITE, 'center'); this.text(`eliminações ${this.tKills}   precisão ${this.tShots ? Math.floor(this.tHits * 100 / this.tShots) : 0}%`, x, 88 * S, 26 * S, WHITE, 'center'); }
    else if (s) { const sec = Math.floor(s.left / 1000); this.text(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, x, 44 * S, 46 * S, sec < 30 ? RED : WHITE, 'center'); if (me) { this.rect(x - 170 * S, 0, x - 162 * S, 58 * S, hex(SHIRTS[me.shirt])); this.text(String(me.kills), x - 112 * S, 44 * S, 46 * S, WHITE, 'center'); }
      const q = [...this.rivals].sort(byScore)[0]; if (q) { this.rect(x + 162 * S, 0, x + 170 * S, 58 * S, hex(SHIRTS[q.shirt])); this.text(String(q.kills), x + 112 * S, 44 * S, 46 * S, WHITE, 'center'); } this.text(`até ${R.killsToWin}`, x, 80 * S, 22 * S, SOFT, 'center'); }
    this.feed = this.feed.filter(f => t - f.t < 5000); this.feed.forEach((f, i) => { const y = (20 + i * 46) * S; c.font = `${26 * S}px Jersey, monospace`; const lw = c.measureText(f.s).width; this.rect(r - lw - 24 * S, y, r, y + 40 * S, f.mine ? 'rgba(122,31,24,.8)' : DARK); this.text(f.s, r - 12 * S, y + 29 * S, 26 * S, WHITE, 'right'); });
    if (t < this.alertUntil && this.alive) { const y = H * 0.27; this.rect(x - 230 * S, y - 40 * S, x + 230 * S, y + 16 * S, 'rgba(184,50,31,.87)'); this.text(this.alert, x, y, 42 * S, WHITE, 'center'); } else if (t < this.bannerUntil) this.text(this.banner, x, H * 0.27, 50 * S, YELLOW, 'center');
    if (s?.phase === 'JOGANDO' && s.wait > 0) { this.rect(0, H * 0.3, W, H * 0.66, 'rgba(16,20,30,.85)'); this.text('TODOS APONTEM PARA O MESMO LADO', x, H * 0.41, 56 * S, YELLOW, 'center'); this.text('escolham uma parede e fiquem parados', x, H * 0.48, 32 * S, WHITE, 'center'); this.text(String(Math.ceil(s.wait / 1000)), x, H * 0.62, 80 * S, WHITE, 'center'); }
    if (!this.alive) { this.rect(0, H * 0.34, W, H * 0.62, 'rgba(16,20,30,.8)'); this.text(`ELIMINADO POR ${this.killedBy.toUpperCase()}`, x, H * 0.46, 58 * S, RED, 'center'); this.text(`volta em ${Math.ceil((me?.respawn ?? 0) / 1000)}`, x, H * 0.55, 38 * S, WHITE, 'center'); }
    const warn = !this.linkUp ? 'SEM CONEXÃO - TENTANDO VOLTAR...' : this.eyes.error ?? (this.eyes.mode ? null : 'PREPARANDO O RECONHECIMENTO...'); if (warn) { this.rect(x - 360 * S, 100 * S, x + 360 * S, 146 * S, this.eyes.error || !this.linkUp ? 'rgba(184,50,31,.93)' : DARK); this.text(warn, x, 133 * S, 28 * S, WHITE, 'center'); }
    if (!this.session) this.text(`${Math.round(1000 / this.frameMs)} fps  detector ${this.eyes.mode || '-'} ${Math.round(this.eyes.ms)} ms${this.low ? '  leve' : ''}`, this.rects.sair.r + this.rects.sair.w + 20 * S, 36 * S, 22 * S, SOFT);
  }
  results(s) {
    const { S, W, H } = this, x = W / 2, won = s.winner === this.session.me, l = x - 380 * S, r = x + 380 * S; let y = 180 * S; this.rect(0, 0, W, H, 'rgba(16,20,30,.85)'); this.text(s.winner === 0 ? 'EMPATE' : won ? 'VITÓRIA!' : 'DERROTA', x, 110 * S, 96 * S, won ? YELLOW : s.winner === 0 ? WHITE : RED, 'center');
    this.text('JOGADOR', l + 40 * S, y, 26 * S, SOFT); this.text('ELIMINOU', r - 170 * S, y, 26 * S, SOFT, 'right'); this.text('MORREU', r - 20 * S, y, 26 * S, SOFT, 'right'); y += 16 * S;
    for (const p of [...s.players].sort(byScore)) { this.rect(l, y, r, y + 58 * S, p.id === this.session.me ? 'rgba(44,76,110,.8)' : 'rgba(42,51,70,.6)'); this.rect(l, y, l + 14 * S, y + 58 * S, hex(SHIRTS[p.shirt])); this.text(p.name, l + 40 * S, y + 42 * S, 42 * S, WHITE); this.text(String(p.kills), r - 200 * S, y + 42 * S, 42 * S, WHITE, 'right'); this.text(String(p.deaths), r - 50 * S, y + 42 * S, 42 * S, WHITE, 'right'); y += 66 * S; }
    if (this.session.isHost) this.label('denovo', 'JOGAR DE NOVO', 36, 0x2E8B45); else this.text('esperando o dono da sala', this.rects.denovo.x, this.rects.denovo.y + 10 * S, 28 * S, SOFT, 'center'); this.label('fechar', 'SAIR', 36);
  }
}
