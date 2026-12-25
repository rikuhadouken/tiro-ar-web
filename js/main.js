import { SHIRTS, R, cleanName, readCode } from './core.js';
import { Host, Guest } from './net.js';
import { Motion, Eyes } from './eyes.js';
import { Game } from './game.js';
import { Torch } from './torch.js';
import { unlock, play } from './sfx.js';

const $ = s => document.querySelector(s), app = $('#app'), video = $('video'), canvas = $('canvas'), mem = {};
const get = k => { try { return localStorage[k]; } catch { return mem[k]; } }, set = (k, v) => { mem[k] = v; try { localStorage[k] = v; } catch { /* navegação privada */ } };
const motion = new Motion(); let session = null, game = null, eyes = null, stream = null, lobbyKey = '', wake = null, screen_ = '';
const token = () => { if (!get('id')) set('id', Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')); return get('id'); };
const me = () => ({ name: cleanName(get('nome')), shirt: SHIRTS[get('cor')] !== undefined ? get('cor') : 'VERMELHO', token: token() });
const torch = new Torch(() => stream?.getVideoTracks()[0]);
// sala em andamento, para voltar se o navegador recarregar a página
const lastRoom = () => { try { const s = JSON.parse(get('sala')); return Date.now() - s.at < 120000 ? s : null; } catch { return null; } };
let savedAt = 0; function saveRoom() { if (!session || Date.now() - savedAt < 1500) return; savedAt = Date.now(); set('sala', JSON.stringify(session.isHost ? { at: savedAt, host: session.saved(), code: session.code } : { at: savedAt, code: session.code })); }

// ---------- peças ----------
function el(tag, cls, text, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...kids); return e; }
// chaves de propósito: um onkeydown que devolve false cancela a tecla e impede de digitar
const onEnter = (i, f) => i.addEventListener('keydown', e => { if (e.key === 'Enter') f(); });
const btn = (s, cls, f) => { const b = el('button', 'btn ' + cls, s); b.onclick = () => { unlock(); play('troca', 0.5, 1.3); f(); }; return b; };
function page(name, title, sub, ...items) { screen_ = name; document.body.className = 'menu'; app.replaceChildren(el('header', '', '', el('h1', '', title), el('p', '', sub)), el('main', '', '', ...items)); app.querySelector('main').scrollTop = 0; }
function box(text, title, acts = [['OK', () => {}]]) { const d = el('dialog', '', '', ...(title ? [el('h2', '', title)] : []), ...text.split('\n').map(t => el('p', '', t)), el('div', 'row', '', ...acts.map(([s, f]) => btn(s, 'cinza', () => { d.close(); d.remove(); f(); })))); d.oncancel = e => e.preventDefault(); document.body.append(d); d.showModal(); }
function shirts(sel, taken, pick) { const r = el('div', 'shirts'); for (const s in SHIRTS) { const off = taken.includes(s) && s !== sel, b = el('button', 'shirt' + (s === sel ? ' sel' : ''), off ? 'X' : ''); b.style.background = '#' + SHIRTS[s].toString(16).padStart(6, '0'); b.ariaLabel = `Camiseta ${s.toLowerCase()}`; b.ariaPressed = s === sel; b.disabled = off; b.onclick = () => pick(s); r.append(b); } return r; }

// ---------- menus ----------
function menu(code = readCode(location.hash)) {
  const nome = el('input'); nome.placeholder = 'Jogador'; nome.maxLength = 12; nome.value = get('nome') ?? ''; nome.ariaLabel = 'Seu nome'; nome.oninput = () => set('nome', nome.value); onEnter(nome, () => nome.blur());
  const cor = el('div'), draw = () => cor.replaceChildren(shirts(me().shirt, [], s => { set('cor', s); draw(); })); draw();
  const back = lastRoom(); if (back) code = null;
  page('menu', 'TIRO AR', 'O mundo real é o mapa', ...(back ? [btn(`VOLTAR PARA A SALA ${back.code}`, 'azul grande', () => ready(() => back.host ? host(back.host) : enter(back.code)))] : []), el('label', '', 'SEU NOME'), nome, el('label', '', 'SUA COR'), cor, ...(code ? [btn(`ENTRAR NA SALA ${code}`, 'azul grande', () => ready(() => enter(code)))] : []), btn('CRIAR SALA', code ? 'cinza' : 'verde', () => ready(() => host())), ...(code ? [] : [btn('ENTRAR NUMA SALA', 'azul', join)]), el('div', 'row', '', btn('TREINO', 'marrom', () => ready(() => start(null))), btn('COMO JOGAR', 'cinza', help)));
}
function help() {
  const t = [['1. UM CELULAR POR PESSOA', 'Um cria a sala e manda o link ou mostra o QR Code. Os outros abrem no Chrome ou no Safari. Funciona no Wi-Fi e no 4G; no mesmo Wi-Fi é mais garantido.'], ['2. MIRE DE VERDADE', 'Celular deitado. Aponte a câmera para o adversário: a mira fica vermelha em cima dele. Na cabeça dói mais.'], ['3. GRANADAS', 'Explosiva: acerta quem estiver perto do ponto mirado. Flash: cega quem estiver olhando, então vire a câmera. Smoke: esconde você na tela dos outros.'], ['4. COM 3 OU MAIS', 'No começo da partida, todos apontam o celular para o mesmo lado e ficam parados até o fim da contagem. Depois os celulares avisam uns aos outros para onde apontam, e o jogo sabe quem é quem. Um ? em cima da pessoa quer dizer que ele ainda está em dúvida.'], ['TELA CHEIA NO IPHONE', 'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.'], ['CUIDADO', 'Olhe por onde anda. Nada de rua, escada ou piscina. Jogue só com quem topou brincar.']];
  page('ajuda', 'COMO JOGAR', 'Para Android e iPhone', ...t.flatMap(([a, b]) => [el('h2', '', a), el('p', '', b)]), btn('VOLTAR', 'cinza', () => menu()));
}
function join() {
  const c = el('input'); c.placeholder = 'Código'; c.maxLength = 60; c.autocapitalize = 'characters'; c.autocomplete = 'off'; c.spellcheck = false; c.ariaLabel = 'Código da sala'; const go = () => { const k = readCode(c.value); k ? ready(() => enter(k)) : box('Código inválido. São 5 letras e números.'); }; onEnter(c, go);
  page('entrar', 'ENTRAR', 'Peça o código para quem criou a sala', el('label', '', 'CÓDIGO DA SALA'), c, btn('ENTRAR', 'azul', go), btn('VOLTAR', 'cinza', () => menu()));
}

/** Tudo que o navegador só libera dentro de um toque: som, sensor, tela cheia e câmera. */
async function ready(next) {
  unlock(); const go = async () => {
    unlock(); const mot = motion.start(); full();
    if (!navigator.mediaDevices?.getUserMedia) { box('Este navegador não libera a câmera. Se você abriu o link dentro do Instagram ou WhatsApp, abra no Chrome ou no Safari.'); return; }
    await mot; try { await camera(); } catch (e) { box(e?.name === 'NotAllowedError' ? 'O cenário do jogo é a sua câmera. Libere a câmera para este site nas configurações do navegador e recarregue a página. Nenhuma imagem é gravada ou enviada.' : 'Não consegui abrir a câmera. Feche outros aplicativos que estejam usando a câmera e tente de novo.', 'Câmera bloqueada'); return; }
    eyes ??= new Eyes(video, motion); awake(); next();
  };
  if (get('aviso')) go(); else box('Você vai andar olhando para a tela. Jogue num lugar aberto, longe de rua, escada e piscina, e só com quem topou brincar.\nA imagem da câmera fica no seu celular: não é gravada nem enviada.', 'Antes de jogar', [['ENTENDI', () => { set('aviso', '1'); go(); }]]);
}
async function camera() {
  if (stream?.active && stream.getVideoTracks()[0]?.readyState === 'live') return; const weak = (navigator.deviceMemory ?? 4) <= 2 || (navigator.hardwareConcurrency ?? 4) <= 4 && /Android/.test(navigator.userAgent);
  stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: weak ? 640 : 1280 }, height: { ideal: weak ? 480 : 720 }, frameRate: { ideal: 30 } } }); video.srcObject = stream; await video.play().catch(() => {});
}
const root = document.documentElement, isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement), canFull = () => !!(root.requestFullscreen || root.webkitRequestFullscreen);
async function goFull() { await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen()); }
const lock = async () => { try { await screen.orientation?.lock?.('landscape'); } catch { /* o iPhone não permite; o aviso de virar resolve */ } };
async function full() { try { if (!isFull() && canFull() && matchMedia('(pointer:coarse)').matches) await goFull(); } catch { /* sem toque recente; sobra o botão */ } await lock(); }
// ---------- botão de tela cheia ----------
const cheia = $('#cheia'), installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || (matchMedia('(display-mode: fullscreen)').matches && !isFull());
cheia.hidden = installed; // aberto pelo ícone da Tela de Início já ocupa tudo
const drawFull = () => { cheia.classList.toggle('on', isFull()); cheia.ariaLabel = isFull() ? 'Sair da tela cheia' : 'Tela cheia'; cheia.querySelector('span').textContent = isFull() ? 'SAIR DA TELA CHEIA' : 'TELA CHEIA'; };
for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { drawFull(); game?.resize(); });
cheia.onclick = async () => {
  if (isFull()) { (document.exitFullscreen ?? document.webkitExitFullscreen).call(document); return; }
  if (canFull()) { try { await goFull(); await lock(); return; } catch { /* mostra a alternativa */ } }
  box('Este navegador não deixa um site ocupar a tela toda. Para jogar em tela cheia:\n1. Toque em Compartilhar (o quadrado com a seta para cima).\n2. Toque em Adicionar à Tela de Início.\n3. Abra o Tiro AR pelo ícone novo.', 'Tela cheia no iPhone');
};
async function awake() { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* sem suporte */ } }
document.addEventListener('visibilitychange', () => { if (document.hidden || !stream) return; awake(); unlock(); camera().catch(() => {}); });

// ---------- sala ----------
const ui = {
  onReady(code) { if (screen_ === 'sala') lobby(code); },
  onState(s) {
    saveRoom();
    if (s.phase === 'JOGANDO' && !game) start(session); if (game) { if (eyes) eyes.active = s.phase === 'JOGANDO'; game.onState(s); return; }
    const key = s.players.map(p => p.id + p.name + p.shirt + p.online).join() + session?.me; if (screen_ !== 'sala' || key === lobbyKey) return; lobbyKey = key; people(s);
  },
  onEvent(m) { if (game) game.onEvent(m); }, onLink(up) { if (game) game.linkUp = up; else if (screen_ === 'sala') { lobbyKey = ''; $('#dica').textContent = up ? '' : 'Conexão caiu, tentando voltar...'; } }, onEnd(why) { quit(); box(why); },
};
function host(saved) { session = new Host(me(), ui, saved); lobby(); }
function enter(code) { session = new Guest(code, me(), ui); lobby(); }
function lobby(code) {
  lobbyKey = ''; const h = session?.isHost ?? true, top = [];
  if (h) {
    if (code) {
      const link = `${location.origin}${location.pathname}#${code}`, q = qrcode(0, 'M'); q.addData(link); q.make(); const i = el('img', 'qr'); i.src = q.createDataURL(6, 12); i.alt = 'QR Code da sala';
      top.push(el('div', 'convite', '', i, el('div', '', '', el('label', '', 'CÓDIGO DA SALA'), el('strong', '', code), btn('MANDAR LINK', 'azul', async () => { try { if (navigator.share) { await navigator.share({ title: 'Tiro AR', text: 'Entra na minha sala do Tiro AR:', url: link }); return; } } catch (e) { if (e?.name === 'AbortError') return; } try { await navigator.clipboard.writeText(link); box('Link copiado.'); } catch { box(link, 'Copie o link'); } }))));
    } else top.push(el('p', '', code === null ? 'Sem conexão com a internet. Tentando de novo...' : 'Criando a sala...'));
  }
  const s = btn('COMEÇAR', 'verde', () => session?.send({ t: 'start' })); s.id = 'comecar'; s.disabled = true; const l = el('div'); l.id = 'lista'; const c = el('div'); c.id = 'cores'; const d = el('p', '', h ? '' : 'Conectando...'); d.id = 'dica';
  page('sala', 'SALA', h ? 'Peça para os outros entrarem' : 'Esperando o dono começar', ...top, el('label', '', 'JOGADORES'), l, el('label', '', 'SUA COR'), c, d, ...(h ? [s] : []), btn('SAIR DA SALA', 'vermelho', quit)); if (session?.state) ui.onState(session.state);
}
const hex = c => '#' + c.toString(16).padStart(6, '0');
function people(s) {
  $('#lista').replaceChildren(...s.players.map(p => { const i = el('i'); i.style.background = hex(SHIRTS[p.shirt]); return el('div', 'jog', '', i, el('span', '', p.name + (p.id === session.me ? ' (você)' : '') + (p.online ? '' : ' - caiu'))); }));
  const eu = s.players.find(p => p.id === session.me), n = s.players.filter(p => p.online).length; if (eu) $('#cores').replaceChildren(shirts(eu.shirt, s.players.map(p => p.shirt), c => { set('cor', c); session.send({ t: 'shirt', shirt: c }); }));
  $('#dica').textContent = n < 2 ? 'Falta pelo menos mais um jogador.' : n === 2 ? 'Pronto! Pode começar.' : 'Pronto! Ao começar, todos apontam o celular para o mesmo lado por 6 segundos. É assim que o jogo sabe quem é quem.'; const b = $('#comecar'); if (b) b.disabled = n < 2;
}

// ---------- jogo ----------
function start(s) { screen_ = 'jogo'; document.querySelectorAll('dialog').forEach(d => d.remove()); app.replaceChildren(); document.body.className = 'jogo'; full(); video.style.transform = ''; video.play().catch(() => {}); eyes.active = true; eyes.tracks = []; game = new Game(canvas, eyes, motion, s, torch, z => { video.style.transform = z > 1 ? `scale(${z})` : ''; }, leave); }
function leave() { if (!session) { quit(); return; } if (session.state?.phase === 'FIM') { quit(); return; } box(session.isHost ? 'Sair fecha a sala para todo mundo. Sair mesmo?' : 'Sair da partida?', null, [['SAIR', quit], ['FICAR', () => {}]]); }
function quit() { set('sala', '');  game?.stop(); game = null; eyes?.close(); session?.stop(); session = null; if (location.hash) history.replaceState(null, '', location.pathname); menu(null); }
addEventListener('beforeunload', e => { if (session?.isHost && session.state?.players.length > 1) e.preventDefault(); });
addEventListener('pagehide', () => { savedAt = 0; saveRoom(); session?.stop(true); }); addEventListener('pageshow', e => e.persisted && location.reload()); addEventListener('hashchange', () => { if (screen_ === 'menu') menu(); });
window.tiro = { get session() { return session; }, get game() { return game; }, get eyes() { return eyes; }, motion, R };
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
menu();
