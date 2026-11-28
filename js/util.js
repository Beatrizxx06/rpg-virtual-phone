// RPG Virtual Phone — utilitários compartilhados
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
export const clone = (o) => JSON.parse(JSON.stringify(o ?? null));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Mapa {id: item|null} -> lista ordenada de itens vivos
export function live(map, sortKey) {
  const arr = Object.entries(map || {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => ({ ...v, id }));
  if (sortKey) arr.sort((a, b) => (a[sortKey] ?? 0) - (b[sortKey] ?? 0));
  return arr;
}

export function deepMerge(a, b) {
  const out = a && typeof a === 'object' && !Array.isArray(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = v;
  }
  return out;
}

// Só aceitamos URLs seguras como fonte de mídia
export function safeUrl(u) {
  u = String(u || '');
  if (/^(https:\/\/|blob:|\/_blob\/|data:(image|audio|video)\/|data:application\/pdf|data:text\/plain)/i.test(u)) return u;
  return '';
}

export async function sha(s) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('rvp:' + s));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch {
    let h = 2166136261; for (const c of 'rvp:' + s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return 'f' + (h >>> 0).toString(16);
  }
}

// ---------- Relógio fictício ----------
// dev.clock = { manual: bool, base: ms fictício, setAt: ms real }
export function fakeNow(dev) {
  const c = dev?.clock;
  if (c?.manual && c.base) return c.base + (Date.now() - (c.setAt || Date.now()));
  return Date.now();
}
export function fakeTs(dev, realTs) {
  const c = dev?.clock;
  if (c?.manual && c.base && realTs) return c.base + (realTs - (c.setAt || realTs));
  return realTs;
}
const pad = (n) => String(n).padStart(2, '0');
export const fmtTime = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const MES = MESES;
export const fmtDateLong = (ms) => { const d = new Date(ms); const s = `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`; return s[0].toUpperCase() + s.slice(1); };
export const fmtDate = (ms) => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
export const fmtDT = (ms) => `${fmtDate(ms)} ${fmtTime(ms)}`;
export function fmtRel(ms, now) {
  const d = new Date(ms), n = new Date(now);
  if (d.toDateString() === n.toDateString()) return fmtTime(ms);
  const y = new Date(now - 864e5);
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}
export const fmtDur = (s) => `${Math.floor((s || 0) / 60)}:${pad(Math.floor((s || 0) % 60))}`;
export function toLocalInput(ms) { const d = new Date(ms || Date.now()); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function fromLocalInput(v) { const t = new Date(v).getTime(); return isNaN(t) ? Date.now() : t; }

// ---------- Texto corrompido ----------
const ZALGO = ['̀', '́', '̴', '̵', '̶', '̷', '̸', '̕', '̛', '̀', '́', '͘', '̡', '̢', '̧', '̨', '͠', '͡', '҉'];
const BLOCKS = '▓░▒█▚▞#%&@¿';
export function corrupt(text, level = 2) {
  let out = '';
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const ch of String(text || '')) {
    if (ch !== ' ' && rnd() < 0.08 * level) { out += BLOCKS[Math.floor(rnd() * BLOCKS.length)]; continue; }
    out += ch;
    if (ch !== ' ') for (let i = 0; i < level; i++) if (rnd() < 0.5) out += ZALGO[Math.floor(rnd() * ZALGO.length)];
  }
  return out;
}

// ---------- Mini markdown seguro ----------
// # título, **negrito**, *itálico*, ~~riscado~~, > citação, - lista, [texto](endereco), ![legenda](url), ||pista escondida||, [ ] / [x] checklist
export function md(src, opts = {}) {
  const lines = String(src || '').split(/\r?\n/);
  let html = '', inList = false;
  const inline = (t) => {
    let s = esc(t);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => { const url = safeUrl(u.replace(/&amp;/g, '&')); return url ? `<img class="md-img" src="${esc(url)}" alt="${alt}">` : ''; });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, u) => `<a class="md-link" data-href="${u}">${txt}</a>`);
    s = s.replace(/\|\|(.+?)\|\|/g, (m, t2) => `<span class="clue-hidden" data-clue="${t2}">${opts.reveal ? t2 : t2.replace(/./g, '█')}</span>`);
    s = s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/~~(.+?)~~/g, '<s>$1</s>');
    return s;
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (/^\s*[-•] /.test(l) || /^\s*\[( |x)\] /i.test(l)) {
      if (!inList) { html += '<ul class="md-ul">'; inList = true; }
      const chk = l.match(/^\s*\[( |x)\] (.*)$/i);
      if (chk) html += `<li class="md-chk ${chk[1].toLowerCase() === 'x' ? 'on' : ''}"><span class="box"></span>${inline(chk[2])}</li>`;
      else html += `<li>${inline(l.replace(/^\s*[-•] /, ''))}</li>`;
      continue;
    }
    if (inList) { html += '</ul>'; inList = false; }
    if (!l.trim()) { html += '<div class="md-gap"></div>'; continue; }
    const h = l.match(/^(#{1,3}) (.*)$/);
    if (h) { html += `<h${h[1].length + 1} class="md-h">${inline(h[2])}</h${h[1].length + 1}>`; continue; }
    if (l.startsWith('> ')) { html += `<blockquote class="md-q">${inline(l.slice(2))}</blockquote>`; continue; }
    if (l === '---') { html += '<hr class="md-hr">'; continue; }
    html += `<p>${inline(l)}</p>`;
  }
  if (inList) html += '</ul>';
  return html;
}

// ---------- Arquivos ----------
export function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
}
export async function compressImage(file, max = 1280, q = 0.82) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') return file;
  const url = await readAsDataURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
  return new File([blob], (file.name || 'img').replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}
export function fileKind(type = '', name = '') {
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('video/')) return 'video';
  if (type === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (type.startsWith('text/') || /\.(txt|md)$/i.test(name)) return 'text';
  return 'other';
}

// ---------- Som (sintetizado, sem arquivos externos) ----------
let ctx = null;
const loops = new Map();
function ac() { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } } if (ctx?.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
function tone(freq, start, dur, vol, type = 'sine', slideTo) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + start);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + start);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination); o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
}
function noise(start, dur, vol) {
  const c = ac(); if (!c) return;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = vol;
  s.connect(g).connect(c.destination); s.start(c.currentTime + start);
}
const PATTERNS = {
  notif: { classico: (v) => { tone(880, 0, 0.12, v); tone(1320, 0.12, 0.2, v); }, digital: (v) => { tone(1200, 0, 0.06, v, 'square'); tone(1600, 0.08, 0.08, v, 'square'); }, sussurro: (v) => { tone(220, 0, 0.6, v * 0.8, 'sine', 180); noise(0, 0.4, v * 0.15); }, estatica: (v) => { noise(0, 0.35, v * 0.5); tone(90, 0, 0.3, v, 'sawtooth'); } },
  ring: { classico: (v) => { for (let i = 0; i < 2; i++) { tone(440, i * 0.5, 0.4, v, 'triangle'); tone(480, i * 0.5, 0.4, v * 0.8, 'triangle'); } }, digital: (v) => { [0, .15, .3, .6, .75, .9].forEach((t, i) => tone(i % 2 ? 988 : 1319, t, 0.12, v, 'square')); }, sussurro: (v) => { tone(196, 0, 1.4, v, 'sine', 147); tone(233, 0.2, 1.2, v * 0.5, 'sine', 175); }, estatica: (v) => { noise(0, 1.2, v * 0.4); tone(60, 0, 1.2, v, 'sawtooth', 45); } },
};
export const Sound = {
  volume: 0.6,
  style: 'classico',
  unlock() { ac(); },
  play(kind, style) {
    const v = 0.25 * this.volume; if (v <= 0) return;
    const st = style || this.style;
    if (kind === 'notif' || kind === 'ring') return (PATTERNS[kind][st] || PATTERNS[kind].classico)(v);
    if (kind === 'urgent') { [0, .25, .5, .75].forEach((t) => tone(1046, t, 0.18, v * 1.2, 'square')); return; }
    if (kind === 'tap') return tone(1800, 0, 0.03, v * 0.3);
    if (kind === 'unlock') { tone(660, 0, 0.08, v * 0.6); tone(990, 0.07, 0.12, v * 0.6); return; }
    if (kind === 'error') { tone(200, 0, 0.18, v, 'square'); tone(150, 0.18, 0.25, v, 'square'); return; }
    if (kind === 'boot') { tone(392, 0, 0.5, v * .7); tone(523, .25, .5, v * .7); tone(784, .5, .9, v * .7); return; }
    if (kind === 'glitch') { noise(0, 0.5, v); tone(70, 0, .5, v, 'sawtooth', 40); return; }
    if (kind === 'hangup') { tone(480, 0, .2, v); tone(480, .3, .2, v); tone(480, .6, .2, v); return; }
    if (kind === 'dial') { tone(425, 0, 1, v * .6); return; }
  },
  loop(key, kind, style, every = 2000) {
    this.stop(key); this.play(kind, style);
    loops.set(key, setInterval(() => this.play(kind, style), every));
  },
  stop(key) { if (loops.has(key)) { clearInterval(loops.get(key)); loops.delete(key); } },
  stopAll() { for (const k of [...loops.keys()]) this.stop(k); },
};

export function speak(text, { pitch = 0.6, rate = 0.85, onend } = {}) {
  try {
    const s = window.speechSynthesis; if (!s) { onend?.(); return () => {}; }
    s.cancel();
    const u = new SpeechSynthesisUtterance(String(text || ''));
    u.lang = 'pt-BR'; u.pitch = pitch; u.rate = rate; u.volume = Sound.volume;
    u.onend = () => onend?.(); u.onerror = () => onend?.();
    s.speak(u);
    return () => s.cancel();
  } catch { onend?.(); return () => {}; }
}
export function vibrate(pattern = [200, 100, 200]) { try { navigator.vibrate?.(pattern); } catch {} }

// ---------- Ícones (traço, 24x24) ----------
const P = {
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h6M9 16h6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
  fwd: '<path d="m9 18 6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  bt: '<path d="m7 7 10 10-5 5V2l5 5L7 17"/>',
  plane: '<path d="M10 20v-6l-7-3V9l7 1V5a2 2 0 0 1 4 0v5l7-1v2l-7 3v6l3 1v1l-5-1-5 1v-1z"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>',
  vol: '<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M22 20a7 7 0 0 0-4-6.3"/>',
  in: '<path d="M17 7 7 17M7 9v8h8"/>',
  out: '<path d="M7 17 17 7M9 7h8v8"/>',
  missed: '<path d="m4 7 8 8 8-8M4 7h5"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  pin: '<path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  square: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  power: '<path d="M12 3v9M6.3 7a8 8 0 1 0 11.4 0"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.8-4M4 4v4h4M4 13a8 8 0 0 0 14.8 4M20 20v-4h-4"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  signal: '<path d="M4 20v-3M9 20v-7M14 20v-11M19 20V4"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
  skull: '<path d="M5 11a7 7 0 0 1 14 0v3l-2 1v3H7v-3l-2-1z"/><circle cx="9" cy="11" r="1.5"/><circle cx="15" cy="11" r="1.5"/><path d="M10 18v2M14 18v2"/>',
  vibrate: '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 8v8M20 8v8M2 10v4M22 10v4"/>',
  wall: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m4 16 5-5 4 4 3-3 4 4"/>',
  msgx: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  dial: '<circle cx="6" cy="5" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="18" cy="5" r="1"/><circle cx="6" cy="11" r="1"/><circle cx="12" cy="11" r="1"/><circle cx="18" cy="11" r="1"/><circle cx="6" cy="17" r="1"/><circle cx="12" cy="17" r="1"/><circle cx="18" cy="17" r="1"/><circle cx="12" cy="22" r="1"/>',
  rec: '<circle cx="12" cy="12" r="6" fill="currentColor"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
};
export const ICON_NAMES = Object.keys(P);
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.square}</svg>`;

export function initials(name) { return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?'; }
export function avatar(url, name, cls = '') {
  const u = safeUrl(url);
  if (u) return `<span class="av ${cls}"><img src="${esc(u)}" alt=""></span>`;
  const hue = [...String(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `<span class="av ${cls}" style="--h:${hue}">${esc(initials(name))}</span>`;
}
