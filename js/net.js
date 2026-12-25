// Conexão direta entre os celulares (WebRTC). O servidor público do PeerJS só apresenta um ao outro.
import { Match, R, newCode } from './core.js';
const PREFIX = 'tiroar-v1-', now = () => performance.now();

/** Quem criou a sala: roda a partida e fala com todos. */
export class Host {
  constructor(me, ui, saved) {
    this.ui = ui; this.isHost = true; this.ping = 0; this.links = new Map(); this.code = saved?.code ?? newCode(); this.keep = !!saved; this.beatAt = now();
    this.match = new Match(m => this.cast(m)); if (saved) this.match.restore(saved.match, now()); this.me = this.match.join({ ...me, v: R.version }, now()).id;
    this.open(); this.timer = setInterval(() => this.tick(), 200); setTimeout(() => !this.dead && this.share(), 0);
  }
  open() {
    const p = this.peer = new Peer(PREFIX + this.code, { debug: 0 });
    p.on('open', () => { this.ready = true; this.ui.onReady?.(this.code); });
    p.on('connection', c => this.accept(c));
    p.on('disconnected', () => { if (!this.dead && !p.destroyed) setTimeout(() => { if (!this.dead && !p.destroyed && p.disconnected) p.reconnect(); }, 2000); });
    p.on('error', e => {
      if (this.dead) return;
      if (e.type === 'unavailable-id' && !this.ready && this.keep) { p.destroy(); setTimeout(() => !this.dead && this.open(), 2500); } // o servidor ainda guarda o código da página que caiu
      else if (e.type === 'unavailable-id' && !this.ready) { this.code = newCode(); p.destroy(); this.open(); }
      else if (!this.ready) { p.destroy(); this.ui.onReady?.(null); setTimeout(() => !this.dead && !this.ready && this.open(), 4000); }
    });
  }
  accept(c) {
    if (this.links.size >= R.maxPlayers * 3) { c.close(); return; }
    const l = { c, id: 0, seen: now() }; this.links.set(c, l);
    c.on('data', m => { if (m && typeof m === 'object' && typeof m.t === 'string') this.got(l, m); });
    c.on('close', () => this.gone(l)); c.on('error', () => this.gone(l));
  }
  got(l, m) {
    const t = now(); l.seen = t;
    if (m.t === 'ping') { send(l.c, { t: 'pong', at: m.at }); return; }
    if (!l.id) {
      if (m.t !== 'hello') return;
      const j = this.match.join(m, t); if (j.no) { send(l.c, { t: 'reject', why: j.no }); setTimeout(() => l.c.close(), 500); return; }
      for (const o of this.links.values()) if (o !== l && o.id === j.id) { o.id = 0; o.c.close(); }
      l.id = j.id; send(l.c, { t: 'welcome', id: j.id }); this.share();
    } else if (m.t === 'leave') { this.match.leave(l.id); l.id = 0; l.c.close(); this.share(); }
    else { this.match.handle(l.id, m, t); if (m.t === 'shirt') this.share(); }
  }
  gone(l) { if (!this.links.delete(l.c)) return; if (l.id) { this.match.disconnected(l.id, now()); this.share(); } }
  tick() {
    const t = now(); if (t - this.beatAt > 2500) for (const l of this.links.values()) l.seen = t; this.beatAt = t; // este celular é que ficou pausado: não derruba ninguém por isso
    for (const l of [...this.links.values()]) if (t - l.seen > 12000) { l.c.close(); this.gone(l); } this.match.tick(t); this.share(); }
  share() { this.cast(this.match.state(now())); }
  cast(m) { for (const l of this.links.values()) if (l.id) send(l.c, m); if (m.t === 'state') this.state = m; m.t === 'state' ? this.ui.onState(m) : this.ui.onEvent(m); }
  send(m) { this.match.handle(this.me, m, now()); if (m.t !== 'shot' && m.t !== 'dir') this.share(); }
  saved() { return { code: this.code, match: this.match.save(now()) }; }
  /** [quiet]: a página está sendo fechada ou recarregada; os outros esperam a volta. */
  stop(quiet) { this.dead = true; clearInterval(this.timer); if (!quiet) for (const l of this.links.values()) send(l.c, { t: 'closed' }); setTimeout(() => this.peer.destroy(), 300); }
}
function send(c, m) { try { if (c.open) c.send(m); } catch { /* o aviso de queda chega pelo close */ } }

/** Quem entrou na sala. Reconecta sozinho. */
export class Guest {
  constructor(code, me, ui) { this.code = code; this.hello = { t: 'hello', v: R.version, ...me }; this.ui = ui; this.isHost = false; this.me = 0; this.ping = 0; this.state = null; this.since = now(); this.dial(); this.timer = setInterval(() => this.beat(), 1000); }
  dial() {
    if (this.dead) return; this.up = false; this.tried = now(); this.peer?.destroy();
    const p = this.peer = new Peer({ debug: 0 }), mine = () => !this.dead && this.peer === p;
    p.on('open', () => {
      if (!mine()) return; const c = this.c = p.connect(PREFIX + this.code, { reliable: true, serialization: 'json' });
      c.on('open', () => { this.heard = now(); send(c, this.hello); });
      c.on('data', m => { if (mine() && m && typeof m === 'object') this.got(m); });
      c.on('close', () => mine() && this.lost());
    });
    p.on('error', e => { if (!mine()) return; if (e.type === 'peer-unavailable' && !this.me) this.fail('Não achei essa sala. Confira o código e se quem criou ainda está com a página aberta.'); else if (e.type === 'browser-incompatible') this.fail('Este navegador não consegue conectar os celulares. Use o Chrome ou o Safari atualizado.'); });
  }
  got(m) {
    this.heard = now();
    if (m.t === 'pong') this.ping = Math.round(now() - m.at);
    else if (m.t === 'welcome') { this.me = m.id; this.up = true; this.ui.onLink(true); }
    else if (m.t === 'reject') this.fail(String(m.why)); else if (m.t === 'closed') this.fail('Quem criou a sala saiu.');
    else if (m.t === 'state') { this.state = m; this.ui.onState(m); } else this.ui.onEvent(m);
  }
  lost() { if (this.up) { this.up = false; this.since = now(); this.ui.onLink(false); this.dial(); } }
  beat() {
    const t = now(), gap = t - (this.beatAt ?? t); this.beatAt = t; if (gap > 2500) { this.heard = Math.max(this.heard ?? 0, t - 3000); this.since += gap; } // voltou de uma pausa do navegador: testa a conexão antes de desistir dela
    if (this.up) { send(this.c, { t: 'ping', at: t }); if (t - this.heard > 6000) this.lost(); return; }
    if (t - this.since > (this.me ? 90000 : 30000)) this.fail(this.me ? 'A conexão com a sala caiu.' : 'Não consegui conectar. Tente colocar os celulares no mesmo Wi-Fi.');
    else if (t - this.tried > 8000) this.dial();
  }
  fail(why) { if (this.dead) return; this.stop(); this.ui.onEnd(why); }
  send(m) { if (this.c) send(this.c, m); }
  stop(quiet) { if (this.dead) return; this.dead = true; clearInterval(this.timer); if (this.c && !quiet) send(this.c, { t: 'leave' }); const p = this.peer; setTimeout(() => p?.destroy(), 300); }
}
