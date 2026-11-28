// RPG Virtual Phone — Central de Controle do Mestre
import { $, esc, uid, slug, live, clone, md, fmtDT, fmtTime, fmtDate, fmtDur, toLocalInput, fromLocalInput, icon, avatar, safeUrl, Sound, fileKind, ICON_NAMES, sha } from './util.js';
import { P } from './backend.js';
import { Phone } from './phone.js';
import { WALLPAPERS, SCENES, APP_TYPES, defaultApps, blankPhone, demoPhone, demoMessages, demoRoom, roomCode, randomNumber } from './demo.js';

const getp = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setp = (p, v) => p.split('.').reverse().reduce((acc, k) => ({ [k]: acc }), v);
const SECTIONS = [
  ['sala', 'users', 'Sala e jogadores'], ['eventos', 'bolt', 'Central de eventos'], ['mensagens', 'chat', 'Mensagens'], ['telefone', 'phone', 'Telefone e contatos'],
  ['galeria', 'image', 'Galeria'], ['arquivos', 'folder', 'Arquivos'], ['internet', 'globe', 'Internet'], ['notas', 'note', 'Notas'], ['calendario', 'calendar', 'Calendário'],
  ['gravador', 'mic', 'Gravador'], ['pistas', 'search', 'Pistas'], ['aparelho', 'gear', 'Aparelho'], ['visual', 'palette', 'Personalização'], ['apps', 'grid', 'Aplicativos'],
  ['registro', 'list', 'Registro de ações'], ['backup', 'download', 'Backup e segurança'],
];
const WALL_OPTS = [['', '— manter —'], ...Object.keys(WALLPAPERS).map((k) => [k, k[0].toUpperCase() + k.slice(1)])];
const MODELS = [['aurora', 'Aurora (ilha dinâmica)'], ['orbit', 'Orbit (câmera furo)'], ['relic', 'Relíquia (antigo, com botão)'], ['cracked', 'Aurora com tela trincada']];
const FONTS = ['Manrope', 'Space Grotesk', 'Special Elite', 'VT323', 'Crimson Pro'];
const RINGS = [['classico', 'Clássico'], ['digital', 'Digital'], ['sussurro', 'Sussurro'], ['estatica', 'Estática']];

export class Master {
  constructor(host, store, { onExit } = {}) {
    this.host = host; this.store = store; this.onExit = onExit;
    this.rooms = []; this.phones = []; this.roomId = null; this.phoneId = null; this.ph = null;
    this.msgs = []; this.evs = []; this.logs = {}; this.allMsgs = {};
    this.sec = 'sala'; this.convId = null; this.target = 'one'; this.when = { mode: 'now', min: 5, at: '' };
    this.subs = {}; this.phoneSubs = {};
    try { this.roomId = localStorage.getItem('rvp-room') || null; this.sec = localStorage.getItem('rvp-sec') || 'sala'; } catch {}
  }
  mount() {
    this.host.innerHTML = `<div class="ms">
      <aside class="ms-side"><div class="ms-brand"><span class="logo">${icon('eye')}</span><div><b>RPG Virtual Phone</b><span>Central do mestre</span></div></div>
        <label class="ms-room"><span>Sala</span><select id="room-sel" aria-label="Sala"></select></label>
        <nav class="ms-nav"></nav>
        <div class="ms-foot"><span class="be">${esc(this.store.label)}</span><button class="lnk" data-a="exit">Sair do painel</button></div></aside>
      <main class="ms-main"><header class="ms-top"></header><section class="ms-body" id="body"></section></main>
      <aside class="ms-prev"><div class="prev-h"><b>Celular ao vivo</b><span id="prev-name"></span><button class="btn sm" id="prev-live" data-a="prevlive" hidden>Usar como jogador</button><button class="ib mob" data-a="prevx" aria-label="Fechar">${icon('x')}</button></div><div id="prev"></div><p class="prev-n">Espelho do que o jogador vê. Você pode navegar sem alterar nada.</p></aside>
      <div id="mdl"></div><div id="toasts"></div></div>`;
    this.root = $('.ms', this.host);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('change', (e) => this.onChange(e));
    this.root.addEventListener('input', (e) => this.onInput(e));
    this.root.addEventListener('submit', (e) => { e.preventDefault(); this.onSubmit(e.target); });
    this.subs.rooms = this.store.watchCol(P.rooms, {}, (l) => { this.rooms = l.map((r) => ({ ...r, id: r._id })).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)); this.onRooms(); }, (e) => this.toast('Erro ao ler salas: ' + (e.message || e.code)));
    this.renderNav(); this.render();
    this.loadT = setTimeout(() => { if (!this.rooms.length && !this._roomsLoaded) this.toast('Sem resposta do servidor ainda…'); }, 10000);
    return this;
  }
  destroy() { Object.values(this.subs).forEach((u) => u && u()); Object.values(this.phoneSubs).forEach((s) => s.forEach((u) => u())); this.preview?.destroy(); this.host.innerHTML = ''; }

  // ---------- dados ----------
  onRooms() {
    this._roomsLoaded = true; clearTimeout(this.loadT);
    if (!this.rooms.find((r) => r.id === this.roomId)) this.roomId = this.rooms[0]?.id || null;
    const sel = $('#room-sel', this.root);
    sel.innerHTML = this.rooms.length ? this.rooms.map((r) => `<option value="${esc(r.id)}" ${r.id === this.roomId ? 'selected' : ''}>${esc(r.name)}</option>`).join('') : '<option value="">Nenhuma sala</option>';
    this.watchRoom();
    this.render();
  }
  room() { return this.rooms.find((r) => r.id === this.roomId) || null; }
  watchRoom() {
    if (this._watchedRoom === this.roomId) return;
    this._watchedRoom = this.roomId;
    try { localStorage.setItem('rvp-room', this.roomId || ''); } catch {}
    this.subs.phones?.();
    this.phones = [];
    if (!this.roomId) { this.selectPhone(null); return; }
    this.subs.phones = this.store.watchCol(P.phones, { where: [['roomId', '==', this.roomId]] }, (l) => {
      this.phones = l.map((p) => ({ ...p, id: p._id })).sort((a, b) => (a.npc ? 1 : 0) - (b.npc ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0));
      this.syncPhoneSubs();
      this.autoProvision();
      if (!this.phones.find((p) => p.id === this.phoneId)) this.selectPhone(this.phones.find((p) => !p.pending)?.id || null);
      else { this.ph = this.phones.find((p) => p.id === this.phoneId); this.render(); }
    });
  }
  syncPhoneSubs() {
    const ids = new Set(this.phones.filter((p) => !p.npc).map((p) => p.id));
    for (const id of Object.keys(this.phoneSubs)) if (!ids.has(id)) { this.phoneSubs[id].forEach((u) => u()); delete this.phoneSubs[id]; delete this.logs[id]; delete this.allMsgs[id]; }
    for (const id of ids) if (!this.phoneSubs[id]) {
      let firstL = true, firstM = true;
      this.phoneSubs[id] = [
        this.store.watchCol(P.logs(id), { orderBy: 'at', dir: 'desc', limit: 80 }, (l) => {
          const prev = new Set((this.logs[id] || []).map((x) => x._id));
          this.logs[id] = l; if (!firstL) { const nw = l.filter((x) => !prev.has(x._id) && x.warn); if (nw.length) this.bump('registro', nw.length); }
          firstL = false; if (this.sec === 'registro' || this.sec === 'sala') this.render(); else this.renderNav();
        }),
        this.store.watchCol(P.msgs(id), {}, (l) => {
          const prev = new Set((this.allMsgs[id] || []).map((x) => x._id));
          this.allMsgs[id] = l.map((m) => ({ ...m, id: m._id })).sort((a, b) => (a.deliverAt || a.at) - (b.deliverAt || b.at));
          if (!firstM) for (const m of l) if (!prev.has(m._id) && m.from === 'me') { const p = this.phones.find((x) => x.id === id); this.toast(`${p?.playerName || 'Jogador'}: “${m.kind === 'text' ? m.text : m.kind === 'audio' ? 'áudio' : 'imagem'}”`, () => { this.selectPhone(id); this.go('mensagens'); this.convId = m.conv; this.render(); }); Sound.play('notif', 'digital'); }
          firstM = false;
          if (id === this.phoneId) { this.msgs = this.allMsgs[id]; }
          if (['mensagens', 'sala', 'eventos'].includes(this.sec)) this.render(); else this.renderNav();
        }),
      ];
    }
    this.renderNav();
  }
  selectPhone(id) {
    if (this.phoneId === id && this.ph) return;
    this.livePhone = false;
    this.phoneId = id; this.ph = this.phones.find((p) => p.id === id) || null; this.convId = null;
    this.msgs = this.allMsgs[id] || [];
    this.subs.evs?.(); this.evs = [];
    if (id) this.subs.evs = this.store.watchCol(P.evs(id), {}, (l) => { this.evs = l.map((e) => ({ ...e, id: e._id })).sort((a, b) => (a.at || 0) - (b.at || 0)); if (this.sec === 'eventos') this.render(); });
    this.mountPreview();
    this.render();
  }
  mountPreview() {
    this.preview?.destroy(); this.preview = null;
    const el = $('#prev', this.root); if (!el) return;
    $('#prev-name', this.root).textContent = this.ph ? (this.ph.npc ? 'Modelo: ' : '') + (this.ph.playerName || '') : '';
    if (!this.phoneId) { el.innerHTML = '<div class="prev-empty">Nenhum celular selecionado</div>'; return; }
    const live = !!this.livePhone && !!this.ph?.test;
    this.preview = new Phone(el, this.store, this.phoneId, live ? {} : { preview: true, mirror: true }).mount();
    const t = $('#prev-live', this.root); if (t) { t.hidden = !this.ph?.test; t.textContent = live ? 'Voltar ao espelho' : 'Usar como jogador'; }
    const n = $('.prev-n', this.root); if (n) n.textContent = live ? 'Você está usando este celular de teste como jogador: tudo o que fizer chega ao painel.' : 'Espelho do que o jogador vê. Você pode navegar sem alterar nada.';
  }
  async autoProvision() {
    for (const p of this.phones.filter((x) => x.pending && !x.npc)) {
      if (this._prov?.has(p.id)) continue;
      const tpl = this.phones.find((x) => x.npc && x.claimCode && String(x.claimCode).toUpperCase() === String(p.claimCode || '').toUpperCase());
      if (!tpl) continue;
      (this._prov ||= new Set()).add(p.id);
      await this.provisionFrom(p, tpl);
      this.toast(`${p.playerName} recebeu o celular “${tpl.playerName}”.`);
    }
  }
  async provisionFrom(p, tpl) {
    const data = clone(tpl); delete data._id; delete data.id; delete data.npc; delete data.claimCode; delete data.status;
    data.owner = p.owner || p.id; data.roomId = this.roomId; data.pending = false; data.createdAt = Date.now();
    data.playerName = p.playerName || data.playerName;
    await this.store.set(P.phone(p.id), data);
    const ms = await this.store.list(P.msgs(tpl.id));
    for (const m of ms) { const id = m._id; delete m._id; await this.store.set(P.msg(p.id, id), m); }
  }

  // ---------- util de escrita ----------
  targets() { return this.target === 'all' ? this.phones.filter((p) => !p.npc && !p.pending).map((p) => p.id) : this.phoneId ? [this.phoneId] : []; }
  async patch(obj, ids = [this.phoneId]) { for (const id of ids.filter(Boolean)) await this.store.patch(P.phone(id), obj); }
  async event(type, payload = {}, ids = this.targets()) {
    if (!ids.length) return this.toast('Selecione um celular');
    const at = this.whenAt();
    for (const id of ids) await this.store.set(P.ev(id, uid('e')), { type, payload, at, createdAt: Date.now(), done: false });
    this.toast(at > Date.now() + 1000 ? `Agendado para ${fmtDT(at)}` : 'Enviado');
  }
  async devChange(dev, label) {
    const ids = this.targets(); if (!ids.length) return this.toast('Selecione um celular');
    const at = this.whenAt();
    if (at > Date.now() + 1000) return this.event('devpatch', { dev }, ids);
    await this.patch({ dev }, ids); this.toast(label || 'Aplicado');
  }
  whenAt() { const w = this.when; if (w.mode === 'delay') return Date.now() + Math.max(0, Number(w.min) || 0) * 60000; if (w.mode === 'at' && w.at) return fromLocalInput(w.at); return Date.now(); }
  toast(t, onClick) {
    const box = $('#toasts', this.root); if (!box) return;
    const el = document.createElement('button'); el.className = 'toast'; el.textContent = t;
    el.onclick = () => { el.remove(); onClick?.(); };
    box.appendChild(el); setTimeout(() => el.remove(), onClick ? 8000 : 3500);
  }
  bump(sec, n) { this.badges ||= {}; this.badges[sec] = (this.badges[sec] || 0) + n; this.renderNav(); }
  go(sec) { this.sec = sec; if (this.badges) this.badges[sec] = 0; try { localStorage.setItem('rvp-sec', sec); } catch {} this.root.classList.remove('nav-open'); this.renderNav(); this.render(); $('#body', this.root).scrollTop = 0; }

  // ---------- modal genérico ----------
  form(title, fields, vals = {}, { submit = 'Salvar', danger = false, wide = false } = {}) {
    return new Promise((resolve) => {
      const m = $('#mdl', this.root);
      const f = (fd, i) => {
        const v = fd.k ? getp(vals, fd.k) : undefined; const n = `f${i}`;
        const lab = (inner) => `<label class="fld ${fd.type === 'check' ? 'chk' : ''} ${fd.half ? 'half' : ''}">${fd.type === 'check' ? inner + `<span>${esc(fd.label)}</span>` : `<span>${esc(fd.label)}</span>` + inner}${fd.help ? `<em>${esc(fd.help)}</em>` : ''}</label>`;
        switch (fd.type) {
          case 'note': return `<p class="fnote">${esc(fd.label)}</p>`;
          case 'textarea': return lab(`<textarea name="${n}" rows="${fd.rows || 4}" placeholder="${esc(fd.ph || '')}">${esc(v ?? fd.def ?? '')}</textarea>`);
          case 'lines': return lab(`<textarea name="${n}" rows="${fd.rows || 4}" placeholder="${esc(fd.ph || 'Uma fala por linha')}">${esc((v || fd.def || []).join('\n'))}</textarea>`);
          case 'select': return lab(`<select name="${n}">${fd.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(v ?? fd.def ?? '') === String(ov) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select>`);
          case 'check': return lab(`<input type="checkbox" name="${n}" ${(v ?? fd.def) ? 'checked' : ''}>`);
          case 'datetime': return lab(`<input type="datetime-local" name="${n}" value="${toLocalInput(v ?? fd.def ?? Date.now())}">`);
          case 'color': return lab(`<input type="color" name="${n}" value="${esc(v || fd.def || '#c8463c')}">`);
          case 'number': return lab(`<input type="number" name="${n}" value="${esc(v ?? fd.def ?? '')}" min="${fd.min ?? ''}" max="${fd.max ?? ''}" step="${fd.step || 1}">`);
          case 'file': { const cur = safeUrl(v); return lab(`${cur && /image|svg/.test(cur.slice(0, 30)) || (cur && fd.accept?.startsWith('image')) ? `<img class="fprev" src="${esc(cur)}" alt="">` : cur ? `<span class="fcur">Arquivo atual mantido</span>` : ''}<input type="file" name="${n}" accept="${esc(fd.accept || '*/*')}">`); }
          default: return lab(`<input type="${fd.type === 'password' ? 'text' : 'text'}" name="${n}" value="${esc(v ?? fd.def ?? '')}" placeholder="${esc(fd.ph || '')}" ${fd.req ? 'required' : ''}>`);
        }
      };
      m.innerHTML = `<div class="mdl-bg"></div><form class="mdl ${wide ? 'wide' : ''}" novalidate><header><b>${esc(title)}</b><button type="button" class="ib" data-x aria-label="Fechar">${icon('x')}</button></header><div class="mdl-b">${fields.map(f).join('')}</div><footer><span class="mdl-st"></span><button type="button" class="btn ghost" data-x>Cancelar</button><button type="submit" class="btn ${danger ? 'danger' : 'pri'}">${esc(submit)}</button></footer></form>`;
      const form = $('form', m);
      const close = (r) => { m.innerHTML = ''; resolve(r); };
      m.querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => close(null)));
      $('.mdl-bg', m).onclick = () => close(null);
      form.onsubmit = async (e) => {
        e.preventDefault(); e.stopPropagation();
        const out = clone(vals) || {};
        const st = $('.mdl-st', m);
        try {
          for (const [i, fd] of fields.entries()) {
            if (!fd.k) continue; const el = form.elements[`f${i}`]; let v;
            if (fd.type === 'check') v = el.checked;
            else if (fd.type === 'number') v = el.value === '' ? null : Number(el.value);
            else if (fd.type === 'datetime') v = fromLocalInput(el.value);
            else if (fd.type === 'lines') v = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
            else if (fd.type === 'file') { const file = el.files?.[0]; if (!file) { v = getp(vals, fd.k) || ''; } else { st.textContent = 'Enviando arquivo…'; v = await this.store.upload(file); out.__file = file; } }
            else v = el.value;
            if (fd.req && !v) { st.textContent = `Preencha: ${fd.label}`; return; }
            const parts = fd.k.split('.'); let o = out; for (const p of parts.slice(0, -1)) { o[p] ||= {}; o = o[p]; } o[parts[parts.length - 1]] = v;
          }
        } catch (err) { st.textContent = err.message || 'Falha no envio'; return; }
        close(out);
      };
      setTimeout(() => form.querySelector('input:not([type=checkbox]):not([type=file]),textarea,select')?.focus(), 30);
    });
  }
  confirm(text, ok = 'Confirmar') { return this.form(text, [], {}, { submit: ok, danger: true }); }

  // ---------- render ----------
  renderNav() {
    const nav = $('.ms-nav', this.root); if (!nav) return;
    const unread = this.unreadFromPlayers();
    nav.innerHTML = SECTIONS.map(([k, ic, l]) => { const b = k === 'mensagens' ? unread : this.badges?.[k] || 0; return `<button class="${this.sec === k ? 'on' : ''}" data-a="go" data-k="${k}">${icon(ic)}<span>${l}</span>${b ? `<b class="nb">${b}</b>` : ''}</button>`; }).join('');
  }
  unreadFromPlayers(id) { const ids = id ? [id] : Object.keys(this.allMsgs); return ids.reduce((n, i) => n + (this.allMsgs[i] || []).filter((m) => m.from === 'me' && !m.gmRead).length, 0); }
  top() {
    const ps = this.phones.filter((p) => !p.pending);
    return `<button class="ib mob" data-a="navopen" aria-label="Menu">${icon('list')}</button>
      <div class="chips-p">${ps.map((p) => { const on = p.status?.seen && Date.now() - p.status.seen < 5 * 60e3; const u = this.unreadFromPlayers(p.id); return `<button class="pchip ${p.id === this.phoneId ? 'on' : ''} ${p.npc ? 'npc' : ''}" data-a="selph" data-id="${esc(p.id)}"><span class="dot ${on ? 'live' : ''}"></span>${esc(p.playerName || 'Jogador')}${p.npc ? ' · modelo' : ''}${u ? `<b class="nb">${u}</b>` : ''}</button>`; }).join('') || '<span class="muted">Nenhum celular nesta sala ainda</span>'}</div>
      <div class="tgt" role="group" aria-label="Destino"><button class="${this.target === 'one' ? 'on' : ''}" data-a="tgt" data-k="one">Este celular</button><button class="${this.target === 'all' ? 'on' : ''}" data-a="tgt" data-k="all">Todos</button></div>
      <button class="ib mob" data-a="prevopen" aria-label="Ver celular">${icon('phone')}</button>`;
  }
  render() {
    if (!this.root) return;
    const body = $('#body', this.root);
    const keep = {};
    body.querySelectorAll('[data-keep]').forEach((el) => (keep[el.dataset.keep] = { v: el.value, f: document.activeElement === el }));
    const keyOf = (el) => el.dataset.keep || (el.dataset.dev && 'dev:' + el.dataset.dev) || (el.dataset.app && 'app:' + el.dataset.app + el.dataset.f) || (el.dataset.ph && 'ph:' + el.dataset.ph) || el.id;
    const act = document.activeElement; let foc = null;
    if (act && body.contains(act) && /INPUT|TEXTAREA/.test(act.tagName) && act.type !== 'file') foc = { k: keyOf(act), v: act.value, s: act.selectionStart, e: act.selectionEnd };
    const sc = body.querySelector('.chatlog')?.scrollTop;
    $('.ms-top', this.root).innerHTML = this.top();
    const needPhone = !['sala', 'backup', 'registro'].includes(this.sec);
    let html;
    if (!this.roomId) html = this.secSala();
    else if (needPhone && !this.ph) html = `<div class="blank">${icon('phone')}<h2>Nenhum celular selecionado</h2><p>Crie ou selecione um celular em “Sala e jogadores”.</p><button class="btn pri" data-a="go" data-k="sala">Ir para Sala e jogadores</button></div>`;
    else html = (this['sec_' + this.sec] || this.secSala).call(this);
    body.innerHTML = html;
    body.querySelectorAll('[data-keep]').forEach((el) => { const k = keep[el.dataset.keep]; if (k) { el.value = k.v; if (k.f) el.focus(); } });
    if (foc?.k) { const el = [...body.querySelectorAll('input,textarea')].find((x) => keyOf(x) === foc.k); if (el) { el.value = foc.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(foc.s, foc.e); } catch {} } }
    const cl = body.querySelector('.chatlog'); if (cl) cl.scrollTop = this._scrollChat ? cl.scrollHeight : sc ?? cl.scrollHeight; this._scrollChat = false;
    this.renderNav();
  }
  h(title, sub = '', right = '') { return `<div class="sh"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="sh-r">${right}</div></div>`; }
  whenBar() {
    const w = this.when;
    return `<div class="when"><span>Quando:</span><div class="seg"><button type="button" class="${w.mode === 'now' ? 'on' : ''}" data-a="when" data-k="now">Agora</button><button type="button" class="${w.mode === 'delay' ? 'on' : ''}" data-a="when" data-k="delay">Daqui a…</button><button type="button" class="${w.mode === 'at' ? 'on' : ''}" data-a="when" data-k="at">Data e hora</button></div>
      ${w.mode === 'delay' ? `<label class="inl"><input type="number" min="0" value="${esc(w.min)}" data-w="min" aria-label="Minutos"> min</label>` : ''}${w.mode === 'at' ? `<input type="datetime-local" value="${esc(w.at || toLocalInput(Date.now() + 600000))}" data-w="at" aria-label="Data e hora">` : ''}
      <span class="tgt-n">Destino: <b>${this.target === 'all' ? `todos (${this.targets().length})` : esc(this.ph?.playerName || '—')}</b></span></div>`;
  }

  // ===== Sala e jogadores =====
  secSala() {
    const r = this.room();
    const rooms = this.rooms.map((x) => `<div class="card room ${x.id === this.roomId ? 'on' : ''}"><div><b>${esc(x.name)}</b><span>Código <code>${esc(x.code)}</code>${x.passHash ? ' · com senha' : ''} · ${x.joinMode === 'blank' ? 'celular vazio' : x.joinMode === 'wait' ? 'aguarda o mestre' : 'celular de demonstração'}</span></div><div class="acts">${x.id !== this.roomId ? `<button class="btn sm" data-a="room-open" data-id="${esc(x.id)}">Abrir</button>` : '<span class="pill">Aberta</span>'}<button class="ib" data-a="room-edit" data-id="${esc(x.id)}" aria-label="Editar sala">${icon('edit')}</button><button class="ib" data-a="room-del" data-id="${esc(x.id)}" aria-label="Excluir sala">${icon('trash')}</button></div></div>`).join('');
    if (!r) return `${this.h('Bem-vindo, mestre', 'Crie a primeira sala da campanha. Os jogadores entram com o código da sala.')}<div class="hero-actions"><button class="btn pri lg" data-a="room-demo">${icon('star')} Criar sala de demonstração</button><button class="btn lg" data-a="room-new">${icon('plus')} Nova sala vazia</button></div>${rooms}`;
    const players = this.phones.filter((p) => !p.npc);
    const npcs = this.phones.filter((p) => p.npc);
    const link = location.href.split('#')[0];
    const allLogs = Object.entries(this.logs).flatMap(([id, l]) => l.map((x) => ({ ...x, pid: id }))).sort((a, b) => b.at - a.at).slice(0, 8);
    return `${this.h(r.name, `Código da sala: <code class="big">${esc(r.code)}</code>`, `<button class="btn" data-a="copy" data-t="${esc(`Entre no RPG Virtual Phone: ${link} — escolha "Sou jogador" e use o código ${r.code}`)}">${icon('copy')} Copiar convite</button>`)}
      <div class="panel"><div class="ph"><b>Jogadores</b><span class="muted">${players.length}</span></div>
          ${players.length ? `<table class="tbl stack"><thead><tr><th>Jogador</th><th>Situação</th><th>Agora</th><th></th></tr></thead><tbody>${players.map((p) => `<tr class="${p.id === this.phoneId ? 'sel' : ''}"><td><b>${esc(p.playerName)}</b><br><span class="muted">${esc(p.number || '')}</span></td><td>${p.pending ? `<span class="pill warn">Aguardando${p.claimCode ? ' · ' + esc(p.claimCode) : ''}</span>` : p.status?.seen ? `<span class="muted">visto ${esc(fmtTime(p.status.seen))}</span>` : '<span class="muted">ainda não abriu</span>'}</td><td>${p.pending ? '' : esc(p.status ? (p.status.unlocked ? (p.status.screen === 'app' ? 'em ' + (p.apps?.[p.status.app]?.name || 'app') : 'tela inicial') : 'bloqueado') : '—')}</td><td class="acts">${p.pending ? `<button class="btn sm pri" data-a="prov" data-id="${esc(p.id)}">Liberar aparelho</button>` : `<button class="btn sm" data-a="selph" data-id="${esc(p.id)}">Controlar</button>`}<button class="ib" data-a="ph-edit" data-id="${esc(p.id)}" aria-label="Editar">${icon('edit')}</button><button class="ib" data-a="ph-reset" data-id="${esc(p.id)}" aria-label="Recarregar demonstração">${icon('refresh')}</button><button class="ib" data-a="ph-del" data-id="${esc(p.id)}" aria-label="Remover">${icon('trash')}</button></td></tr>`).join('')}</tbody></table>` : `<div class="empty">Nenhum jogador ainda. Envie o código <b>${esc(r.code)}</b> — cada jogador abre o site, toca em “Sou jogador” e digita o código.</div>`}
          <div class="row-btns"><button class="btn" data-a="ph-test">${icon('plus')} Criar celular de teste</button></div></div>
      <div class="cols2">
        <div class="panel"><div class="ph"><b>Celulares preparados</b><span class="muted">modelos</span></div>
          <p class="muted sm">Monte um aparelho antes da sessão e dê ao jogador o código de resgate. Ao entrar com esse código, ele recebe exatamente esse celular.</p>
          ${npcs.map((p) => `<div class="card"><div><b>${esc(p.playerName)}</b><span>Código de resgate <code>${esc(p.claimCode || '—')}</code></span></div><div class="acts"><button class="btn sm" data-a="selph" data-id="${esc(p.id)}">Editar conteúdo</button><button class="ib" data-a="npc-apply" data-id="${esc(p.id)}" aria-label="Aplicar a um jogador">${icon('copy')}</button><button class="ib" data-a="ph-del" data-id="${esc(p.id)}" aria-label="Excluir">${icon('trash')}</button></div></div>`).join('')}
          <div class="row-btns"><button class="btn" data-a="npc-new">${icon('plus')} Novo celular preparado</button></div></div>
      </div>
      <div class="cols2">
        <div class="panel"><div class="ph"><b>Últimas ações</b><button class="lnk" data-a="go" data-k="registro">Ver tudo</button></div>${allLogs.map((l) => this.logRow(l)).join('') || '<div class="empty sm">Sem ações registradas</div>'}</div>
        <div class="panel"><div class="ph"><b>Salas</b><button class="btn sm" data-a="room-new">${icon('plus')} Nova</button></div>${rooms}<button class="lnk" data-a="room-demo">+ Criar outra sala de demonstração</button></div>
      </div>`;
  }
  sec_sala() { return this.secSala(); }
  logRow(l) { const p = this.phones.find((x) => x.id === l.pid); return `<div class="log ${l.warn ? 'warn' : ''}"><span class="lt">${esc(fmtTime(l.at))}</span><span class="lp">${esc(p?.playerName || '')}</span><span class="lx">${esc(l.text)}</span></div>`; }

  roomFields() { return [{ k: 'name', label: 'Nome da campanha', req: true }, { k: 'code', label: 'Código de acesso', help: 'Letras e números, sem espaços' }, { k: 'pass', label: 'Senha da sala (opcional)', help: 'Deixe vazio para manter / não usar' }, { k: 'joinMode', label: 'Quando um jogador novo entrar', type: 'select', options: [['demo', 'Recebe o celular de demonstração'], ['blank', 'Recebe um celular vazio'], ['wait', 'Aguarda o mestre liberar']] }, { k: 'clearPass', label: 'Remover senha existente', type: 'check' }]; }
  async saveRoom(id, v) {
    const code = String(v.code || roomCode()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || roomCode();
    const clash = this.rooms.find((r) => r.code === code && r.id !== id);
    if (clash) return this.toast('Já existe uma sala com esse código');
    const data = { name: v.name, code, joinMode: v.joinMode || 'demo' };
    if (v.pass) data.passHash = await sha(v.pass); else if (v.clearPass) data.passHash = '';
    if (id) await this.store.patch(P.room(id), data);
    else { id = uid('r'); await this.store.set(P.room(id), { ...data, passHash: data.passHash || '', master: this.store.uid || '', createdAt: Date.now() }); }
    this.roomId = id; this.watchRoom(); this.toast('Sala salva');
  }
  async createDemoRoom() {
    const id = uid('r'); const r = demoRoom(this.store.uid);
    if (this.rooms.some((x) => x.code === r.code)) r.code = roomCode();
    await this.store.set(P.room(id), r);
    // celular de teste já preenchido para o mestre conhecer
    const pid = 'test-' + uid();
    await this.store.set(P.phone(pid), { ...demoPhone({ owner: pid, roomId: id, playerName: 'Agente de teste' }), test: true });
    for (const m of demoMessages()) await this.store.set(P.msg(pid, uid('m')), m);
    const npc = 'npc-' + uid();
    await this.store.set(P.phone(npc), { ...demoPhone({ owner: '', roomId: id, playerName: 'Celular da Helena' }), npc: true, claimCode: 'HELENA' });
    this.roomId = id; this.watchRoom(); this.toast('Sala de demonstração criada — código ' + r.code);
  }

  // ===== Central de eventos =====
  sec_eventos() {
    const n = Date.now();
    const pend = this.evs.filter((e) => !e.done && e.at > n - 2000).sort((a, b) => a.at - b.at);
    const done = this.evs.filter((e) => e.done).sort((a, b) => (b.doneAt || b.at) - (a.doneAt || a.at)).slice(0, 10);
    const schedMsgs = (this.msgs || []).filter((m) => m.deliverAt && m.deliverAt > n);
    const B = (a, ic, t, sub, cls = '') => `<button class="evb ${cls}" data-a="ev" data-k="${a}">${icon(ic)}<b>${t}</b><span>${sub}</span></button>`;
    const label = { ring: 'Tocar', vibrate: 'Vibrar', notify: 'Notificação', lock: 'Bloquear', unlock: 'Desbloquear', call: 'Ligação', nosignal: 'Perda de sinal', reboot: 'Reiniciar', glitch: 'Falha na tela', typing: 'Digitando', devpatch: 'Alteração do aparelho', lockmsg: 'Mensagem na tela bloqueada' };
    return `${this.h('Central de eventos', 'Dispare acontecimentos no celular agora ou programe para mais tarde.')}${this.whenBar()}
      <div class="evgrid">
        ${B('call', 'phone', 'Ligação', 'Fazer uma chamada aparecer', 'hot')}${B('mystery', 'msgx', 'Mensagem misteriosa', 'De número desconhecido', 'hot')}${B('urgent', 'bell', 'Notificação urgente', 'Alerta vermelho com alarme', 'hot')}
        ${B('notify', 'info', 'Notificação falsa', 'Qualquer app, qualquer texto')}${B('ring', 'music', 'Fazer tocar', 'Toque sem chamada')}${B('vibrate', 'vibrate', 'Vibrar', 'Tremor visual')}
        ${B('lock', 'lock', 'Bloquear tela', 'Força a tela de bloqueio')}${B('unlock', 'unlock', 'Desbloquear', 'Libera o aparelho')}${B('lockmsg', 'skull', 'Mensagem no bloqueio', 'Texto na tela bloqueada')}
        ${B('wall', 'wall', 'Papel de parede', 'Trocar remotamente')}${B('clock', 'clock', 'Alterar horário', 'Relógio fictício')}${B('typing', 'chat', '“Digitando…”', 'Em uma conversa')}
        ${B('nosignal', 'signal', 'Perda de sinal', 'Temporária ou fixa')}${B('signal', 'wifi', 'Restaurar sinal', 'Volta ao normal')}${B('glitch', 'bolt', 'Falha na tela', 'Interferência e estática')}
        ${B('battery', 'bolt', 'Bateria', 'Definir porcentagem')}${B('off', 'power', 'Desligar', 'Tela preta')}${B('on', 'power', 'Ligar', 'Com animação de início')}${B('reboot', 'refresh', 'Reiniciar', 'Desliga e liga')}
      </div>
      <div class="cols2"><div class="panel"><div class="ph"><b>Programados</b><span class="muted">${pend.length + schedMsgs.length}</span></div>
        ${pend.map((e) => `<div class="card"><div><b>${esc(label[e.type] || e.type)}</b><span>${esc(fmtDT(e.at))} · ${esc(this.evDesc(e))}</span></div><button class="ib" data-a="ev-cancel" data-id="${esc(e.id)}" aria-label="Cancelar">${icon('x')}</button></div>`).join('')}
        ${schedMsgs.map((m) => `<div class="card"><div><b>Mensagem programada</b><span>${esc(fmtDT(m.deliverAt))} · ${esc(String(m.text || m.transcript || '').slice(0, 60))}</span></div><button class="ib" data-a="msg-cancel" data-id="${esc(m.id)}" aria-label="Cancelar">${icon('x')}</button></div>`).join('')}
        ${!pend.length && !schedMsgs.length ? '<div class="empty sm">Nada programado para este celular</div>' : ''}</div>
      <div class="panel"><div class="ph"><b>Executados recentemente</b></div>${done.map((e) => `<div class="log"><span class="lt">${esc(fmtTime(e.doneAt || e.at))}</span><span class="lx">${esc(label[e.type] || e.type)} — ${esc(this.evDesc(e))}${e.skipped ? ' (expirado)' : ''}</span></div>`).join('') || '<div class="empty sm">Os eventos aparecem aqui quando o celular do jogador os recebe.</div>'}</div></div>`;
  }
  evDesc(e) { const p = e.payload || {}; return p.title || p.text || p.name || (p.dev ? Object.keys(p.dev).join(', ') : '') || (p.secs ? p.secs + ' s' : ''); }
  async runEv(k) {
    const ph = this.ph; if (!ph) return this.toast('Selecione um celular');
    const contacts = live(ph.contacts);
    switch (k) {
      case 'call': return this.callForm();
      case 'mystery': {
        const v = await this.form('Mensagem misteriosa', [{ k: 'title', label: 'Remetente exibido', def: 'Desconhecido' }, { k: 'text', label: 'Mensagem', type: 'textarea', req: true }, { k: 'corrupt', label: 'Corromper caracteres', type: 'select', options: [['0', 'Não'], ['1', 'Leve'], ['2', 'Médio'], ['3', 'Forte']] }, { k: 'vanish', label: 'Desaparece após ser lida (segundos, 0 = não)', type: 'number', def: 0 }]);
        if (!v) return;
        return this.sendMsgTo({ convId: 'anon_' + slug(v.title || 'desconhecido'), conv: { title: v.title || 'Desconhecido', anon: true, contactId: '', avatar: '' }, msg: { from: 'npc', kind: 'text', text: v.text, corrupt: Number(v.corrupt) || 0, vanish: Number(v.vanish) || 0 } });
      }
      case 'urgent': case 'notify': {
        const v = await this.form(k === 'urgent' ? 'Notificação urgente' : 'Notificação falsa', [{ k: 'app', label: 'Aparece como o app', type: 'select', options: [['', 'Sistema'], ...live(ph.apps, 'order').map((a) => [a.type, a.name])] }, { k: 'appName', label: 'Nome exibido (opcional)', ph: 'Ex.: Banco, Defesa Civil' }, { k: 'title', label: 'Título', req: true }, { k: 'body', label: 'Texto', type: 'textarea' }, { k: 'color', label: 'Cor do ícone', type: 'color', def: k === 'urgent' ? '#d23b2f' : '#64748b' }, ...(k === 'notify' ? [{ k: 'urgent', label: 'Urgente', type: 'check' }] : [])]);
        if (!v) return; return this.event('notify', { ...v, urgent: k === 'urgent' || !!v.urgent });
      }
      case 'ring': case 'vibrate': case 'glitch': { const v = await this.form({ ring: 'Fazer tocar', vibrate: 'Vibrar', glitch: 'Falha na tela' }[k], [{ k: 'secs', label: 'Duração (segundos)', type: 'number', def: k === 'glitch' ? 4 : 6, min: 1, max: 60 }]); if (!v) return; return this.event(k, { secs: v.secs || 5 }); }
      case 'lock': return this.event('lock');
      case 'unlock': return this.event('unlock');
      case 'reboot': return this.event('reboot');
      case 'lockmsg': { const v = await this.form('Mensagem na tela bloqueada', [{ k: 'text', label: 'Texto (vazio para remover)', type: 'textarea', def: ph.dev?.lockMsg || '' }]); if (!v) return; return this.event('lockmsg', { text: v.text }); }
      case 'wall': {
        const v = await this.form('Papel de parede', [{ k: 'preset', label: 'Modelo pronto', type: 'select', options: WALL_OPTS }, { k: 'url', label: 'Ou enviar imagem', type: 'file', accept: 'image/*' }, { k: 'where', label: 'Aplicar em', type: 'select', options: [['both', 'Início e bloqueio'], ['home', 'Tela inicial'], ['lock', 'Tela de bloqueio']] }]);
        if (!v) return; const url = v.url || WALLPAPERS[v.preset]; if (!url) return this.toast('Escolha uma imagem');
        return this.devChange({ ...(v.where !== 'lock' ? { wallHome: url } : {}), ...(v.where !== 'home' ? { wallLock: url } : {}) }, 'Papel de parede alterado');
      }
      case 'clock': {
        const v = await this.form('Alterar horário', [{ k: 'manual', label: 'Usar horário fictício', type: 'check', def: ph.dev?.clock?.manual }, { k: 'at', label: 'Data e hora no celular', type: 'datetime', def: ph.dev?.clock?.manual ? ph.dev.clock.base + (Date.now() - ph.dev.clock.setAt) : Date.now() }, { type: 'note', label: 'O relógio continua andando a partir do horário escolhido. Desmarque para voltar ao horário real.' }]);
        if (!v) return; return this.devChange({ clock: { manual: !!v.manual, base: v.at, setAt: this.whenAt() } }, 'Horário alterado');
      }
      case 'typing': {
        const convs = live(ph.convs); if (!convs.length) return this.toast('Crie uma conversa primeiro');
        const v = await this.form('Mostrar “digitando…”', [{ k: 'conv', label: 'Conversa', type: 'select', options: convs.map((c) => [c.id, this.convTitle(c, ph)]) }, { k: 'secs', label: 'Duração (segundos)', type: 'number', def: 6 }]);
        if (!v) return; return this.event('typing', { conv: v.conv, secs: v.secs || 5 }, [this.phoneId]);
      }
      case 'nosignal': { const v = await this.form('Perda de sinal', [{ k: 'secs', label: 'Duração em segundos (0 = até restaurar)', type: 'number', def: 60 }]); if (!v) return; if (!v.secs) return this.devChange({ signal: 0 }, 'Sinal cortado'); return this.event('nosignal', { secs: v.secs }); }
      case 'signal': return this.devChange({ signal: 4, airplane: false }, 'Sinal restaurado');
      case 'battery': { const v = await this.form('Bateria', [{ k: 'battery', label: 'Porcentagem', type: 'number', min: 0, max: 100, def: ph.dev?.battery ?? 50 }, { k: 'charging', label: 'Carregando', type: 'check', def: ph.dev?.charging }]); if (!v) return; return this.devChange({ battery: Math.max(0, Math.min(100, v.battery ?? 50)), charging: !!v.charging }, 'Bateria alterada'); }
      case 'off': if (!(await this.confirm('Desligar o celular do jogador?', 'Desligar'))) return; return this.devChange({ power: 'off' }, 'Celular desligado');
      case 'on': return this.devChange({ power: 'on' }, 'Celular ligado');
    }
  }
  async callForm(pre = {}) {
    const ph = this.ph; const contacts = live(ph.contacts);
    const v = await this.form('Simular ligação', [{ k: 'contact', label: 'Quem liga', type: 'select', options: [['', '— personalizado —'], ...contacts.map((c) => [c.id, c.name])], def: pre.contact || '' }, { k: 'name', label: 'Nome (se personalizado)', ph: 'Ex.: Hospital São Lázaro' }, { k: 'number', label: 'Número (se personalizado)' }, { k: 'hidden', label: 'Número oculto', type: 'check' }, { k: 'lines', label: 'Falas durante a ligação', type: 'lines', rows: 5, help: 'Aparecem como legenda, uma a uma. Com “Voz sintetizada”, são faladas em voz alta.' }, { k: 'voice', label: 'Voz sintetizada', type: 'check', def: true }, { k: 'audio', label: 'Ou um áudio gravado (opcional)', type: 'file', accept: 'audio/*' }, { k: 'ringtone', label: 'Toque', type: 'select', options: [['', 'Padrão do aparelho'], ...RINGS] }], {}, { submit: 'Ligar' });
    if (!v) return;
    const c = ph.contacts?.[v.contact];
    const lines = v.lines?.length ? v.lines : c?.callScript || [];
    return this.event('call', { name: c?.name || v.name || 'Desconhecido', number: c?.number || v.number || '', avatar: c?.avatar || '', hidden: !!v.hidden, lines, voice: !!v.voice, audio: v.audio || '', ringtone: v.ringtone || '' });
  }

  // ===== Mensagens =====
  convTitle(c, ph = this.ph) { if (!c) return ''; const ct = ph?.contacts?.[c.contactId]; return c.title || ct?.name || 'Conversa'; }
  sec_mensagens() {
    const ph = this.ph; const msgs = this.msgs || [];
    const convs = live(ph.convs).map((c) => { const ms = msgs.filter((m) => m.conv === c.id); return { ...c, last: ms[ms.length - 1], unread: ms.filter((m) => m.from === 'me' && !m.gmRead).length }; }).sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0));
    if (this.convId && !ph.convs?.[this.convId]) this.convId = null;
    const c = this.convId ? ph.convs[this.convId] : null;
    let chat = `<div class="blank sm">${icon('chat')}<p>Escolha uma conversa ou crie uma nova.</p></div>`;
    if (c) {
      const ms = msgs.filter((m) => m.conv === this.convId);
      const unread = ms.filter((m) => m.from === 'me' && !m.gmRead);
      this._gmRead ||= new Set();
      const todo = unread.filter((m) => !this._gmRead.has(m.id)); todo.forEach((m) => this._gmRead.add(m.id));
      if (todo.length) setTimeout(() => todo.forEach((m) => this.store.patch(P.msg(this.phoneId, m.id), { gmRead: true }).catch(() => this._gmRead.delete(m.id))), 300);
      const o = this.msgOpts ||= { from: 'npc', kind: 'text', corrupt: 0, vanish: 0, deleted: false };
      chat = `<div class="chat-h"><div>${avatar(c.avatar || ph.contacts?.[c.contactId]?.avatar, c.anon ? '?' : this.convTitle(c))}<b>${esc(this.convTitle(c))}</b>${c.anon ? '<span class="pill">anônima</span>' : ''}${c.noReply ? '<span class="pill">sem resposta</span>' : ''}</div><div class="acts"><button class="ib" data-a="typing-now" aria-label="Mostrar digitando">${icon('chat')}</button><button class="ib" data-a="conv-edit" data-id="${esc(c.id)}" aria-label="Editar conversa">${icon('edit')}</button><button class="ib" data-a="conv-del" data-id="${esc(c.id)}" aria-label="Excluir conversa">${icon('trash')}</button></div></div>
        <div class="chatlog">${ms.map((m) => this.gmBubble(m)).join('') || '<div class="empty sm">Sem mensagens</div>'}</div>
        <form class="gm-comp" data-f="sendmsg">
          <div class="gm-opts"><label>Enviar como<select data-o="from"><option value="npc" ${o.from === 'npc' ? 'selected' : ''}>${esc(this.convTitle(c))}</option><option value="me" ${o.from === 'me' ? 'selected' : ''}>O próprio jogador</option></select></label>
            <label>Tipo<select data-o="kind"><option value="text" ${o.kind === 'text' ? 'selected' : ''}>Texto</option><option value="audio" ${o.kind === 'audio' ? 'selected' : ''}>Áudio simulado (voz sintética)</option><option value="audiofile" ${o.kind === 'audiofile' ? 'selected' : ''}>Áudio de arquivo</option><option value="image" ${o.kind === 'image' ? 'selected' : ''}>Imagem</option></select></label>
            <label>Corromper<select data-o="corrupt">${[0, 1, 2, 3].map((x) => `<option value="${x}" ${Number(o.corrupt) === x ? 'selected' : ''}>${['Não', 'Leve', 'Médio', 'Forte'][x]}</option>`).join('')}</select></label>
            <label>Some após lida (s)<input type="number" min="0" data-o="vanish" value="${esc(o.vanish || 0)}"></label>
            <label class="chk"><input type="checkbox" data-o="deleted" ${o.deleted ? 'checked' : ''}> Já aparece apagada</label></div>
          ${this.whenBar()}
          <div class="gm-in">${o.kind === 'image' || o.kind === 'audiofile' ? `<input type="file" data-keep="gmfile" id="gmfile" accept="${o.kind === 'image' ? 'image/*' : 'audio/*'}" aria-label="Arquivo">` : ''}<textarea data-keep="gmtext" id="gmtext" rows="2" placeholder="${o.kind === 'audio' ? 'Transcrição — será falada em voz sintética' : o.kind === 'text' ? 'Mensagem…' : 'Legenda / transcrição (opcional)'}"></textarea>${o.kind === 'audio' || o.kind === 'audiofile' ? `<input type="number" min="1" id="gmdur" value="6" aria-label="Duração em segundos" title="Duração (s)">` : ''}<button class="btn pri" type="submit">${icon('send')} Enviar</button></div>
        </form>`;
    }
    return `${this.h('Mensagens', `Conversas de <b>${esc(ph.playerName)}</b>. Respostas do jogador chegam aqui em tempo real.`, `<button class="btn" data-a="conv-new">${icon('plus')} Nova conversa</button>`)}
      <div class="msgs ${c ? 'has-chat' : ''}"><div class="convlist">${convs.map((x) => `<button class="convi ${x.id === this.convId ? 'on' : ''}" data-a="conv-open" data-id="${esc(x.id)}">${avatar(x.avatar || ph.contacts?.[x.contactId]?.avatar, x.anon ? '?' : this.convTitle(x))}<span class="tx"><b>${esc(this.convTitle(x))}</b><span>${x.last ? esc((x.last.from === 'me' ? 'Jogador: ' : '') + (x.last.deleted ? '(apagada)' : x.last.text || x.last.kind)) : 'vazia'}</span></span>${x.unread ? `<b class="nb">${x.unread}</b>` : ''}</button>`).join('') || '<div class="empty sm">Nenhuma conversa</div>'}</div><div class="chatpane">${c ? '<button class="lnk mob" data-a="conv-back">← Conversas</button>' : ''}${chat}</div></div>`;
  }
  gmBubble(m) {
    const st = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou (sem serviço)' }[m.status] || '';
    const sched = m.deliverAt && m.deliverAt > Date.now();
    let body = m.kind === 'audio' ? `${icon('play', 'sm')} Áudio ${fmtDur(m.dur)}${m.transcript ? ` — <i>${esc(m.transcript)}</i>` : ''}${safeUrl(m.url) ? `<audio controls src="${esc(safeUrl(m.url))}"></audio>` : ''}` : m.kind === 'image' ? `${safeUrl(m.url) ? `<img src="${esc(safeUrl(m.url))}" alt="">` : ''}${esc(m.text || '')}` : esc(m.text);
    return `<div class="gb ${m.from === 'me' ? 'me' : 'them'} ${m.deleted ? 'del' : ''} ${sched ? 'sched' : ''}"><div class="gb-b">${body}</div><div class="gb-m">${esc(fmtDT(m.deliverAt || m.at))}${m.from === 'npc' ? ' · ' + st : ''}${m.corrupt ? ' · corrompida' : ''}${m.vanish ? ` · some em ${m.vanish}s` : ''}${m.deleted ? ' · apagada' : ''}${sched ? ' · programada' : ''}
      <button data-a="msg-tdel" data-id="${esc(m.id)}">${m.deleted ? 'restaurar' : 'apagar p/ jogador'}</button><button data-a="msg-rm" data-id="${esc(m.id)}">remover</button></div></div>`;
  }
  async sendMsgTo({ convId, conv, contact, msg }) {
    const ids = this.targets(); if (!ids.length) return this.toast('Selecione um celular');
    const at = this.whenAt(); const now = Date.now();
    for (const id of ids) {
      const ph = this.phones.find((p) => p.id === id);
      const upd = {};
      if (contact && !ph?.contacts?.[conv.contactId]) upd.contacts = { [conv.contactId]: contact };
      if (!ph?.convs?.[convId]) upd.convs = { [convId]: { ...conv, order: now } };
      if (Object.keys(upd).length) await this.store.patch(P.phone(id), upd);
      await this.store.set(P.msg(id, uid('m')), { conv: convId, at: at > now + 1000 ? at : now, ...(at > now + 1000 ? { deliverAt: at } : {}), status: msg.from === 'me' ? 'read' : 'sent', gmRead: true, ...msg });
    }
    this.toast(at > now + 1000 ? `Mensagem programada para ${fmtDT(at)}` : ids.length > 1 ? `Enviada para ${ids.length} celulares` : 'Mensagem enviada');
  }
  async sendFromComposer(form) {
    const c = this.ph?.convs?.[this.convId]; if (!c) return;
    const o = this.msgOpts; const text = $('#gmtext', form).value.trim(); const fileEl = $('#gmfile', form); const dur = Number($('#gmdur', form)?.value || 6);
    let msg = { from: o.from, kind: 'text', text, corrupt: Number(o.corrupt) || 0, vanish: Number(o.vanish) || 0, deleted: !!o.deleted };
    if (o.kind === 'audio') msg = { ...msg, kind: 'audio', text: '', transcript: text, dur };
    if (o.kind === 'image' || o.kind === 'audiofile') {
      const f = fileEl?.files?.[0]; if (!f) return this.toast('Escolha um arquivo');
      this.toast('Enviando arquivo…');
      try { const url = await this.store.upload(f); msg = { ...msg, kind: o.kind === 'image' ? 'image' : 'audio', url, text: o.kind === 'image' ? text : '', transcript: o.kind === 'audiofile' ? text : '', dur }; } catch (e) { return this.toast(e.message); }
    } else if (!text) return;
    const ct = this.ph.contacts?.[c.contactId];
    await this.sendMsgTo({ convId: this.convId, conv: { contactId: c.contactId || '', title: c.title || '', avatar: c.avatar || '', anon: !!c.anon, noReply: !!c.noReply }, contact: ct ? clone(ct) : null, msg });
    $('#gmtext', form).value = ''; if (fileEl) fileEl.value = '';
    this._scrollChat = true; this.render();
  }
  async convForm(id) {
    const ph = this.ph; const c = id ? ph.convs[id] : {};
    const contacts = live(ph.contacts);
    const v = await this.form(id ? 'Editar conversa' : 'Nova conversa', [{ k: 'contactId', label: 'Contato', type: 'select', options: [['__new', '+ Novo contato'], ...contacts.map((x) => [x.id, x.name])], def: c.contactId || '__new' }, { k: 'newName', label: 'Nome do novo contato' }, { k: 'newNumber', label: 'Número do novo contato' }, { k: 'title', label: 'Título exibido (opcional)', help: 'Sobrescreve o nome do contato' }, { k: 'avatar', label: 'Foto do contato/conversa', type: 'file', accept: 'image/*' }, { k: 'anon', label: 'Conversa anônima (número oculto)', type: 'check' }, { k: 'noReply', label: 'Jogador não pode responder', type: 'check' }], { ...c });
    if (!v) return;
    let contactId = v.contactId; const upd = {};
    if (contactId === '__new') { if (!v.newName && !v.title && !v.anon) return this.toast('Informe o nome do contato'); if (v.newName) { contactId = slug(v.newName); upd.contacts = { [contactId]: { name: v.newName, number: v.newNumber || randomNumber(), avatar: v.avatar || '', unknown: false, callScript: [] } }; } else contactId = ''; }
    const cid = id || (v.anon ? 'anon_' : 'c_') + slug(v.title || v.newName || this.ph.contacts?.[contactId]?.name || uid());
    upd.convs = { [cid]: { contactId, title: v.title || '', avatar: v.avatar || '', anon: !!v.anon, noReply: !!v.noReply, order: c.order || Date.now() } };
    await this.patch(upd, this.target === 'all' && !id ? this.targets() : [this.phoneId]);
    this.convId = cid; this.render();
  }

  // ===== CRUD genérico =====
  schemas() {
    const ph = this.ph || {};
    const folders = [['', 'Raiz (sem pasta)'], ...live(ph.folders, 'order').map((f) => [f.id, f.name])];
    return {
      contacts: { path: 'contacts', title: 'Contato', fields: [{ k: 'name', label: 'Nome', req: true }, { k: 'number', label: 'Número', def: randomNumber() }, { k: 'avatar', label: 'Foto', type: 'file', accept: 'image/*' }, { k: 'unknown', label: 'Contato desconhecido / suspeito', type: 'check' }, { k: 'callScript', label: 'Falas quando o jogador ligar', type: 'lines', help: 'Vazio = ninguém atende' }] },
      calls: { path: 'calls', title: 'Chamada no histórico', plural: 'Histórico de chamadas', fields: [{ k: 'name', label: 'Nome', req: true }, { k: 'number', label: 'Número' }, { k: 'dir', label: 'Tipo', type: 'select', options: [['in', 'Recebida'], ['out', 'Efetuada'], ['missed', 'Perdida']] }, { k: 'at', label: 'Quando', type: 'datetime' }, { k: 'dur', label: 'Duração (segundos)', type: 'number', def: 0 }, { k: 'hidden', label: 'Número oculto', type: 'check' }] },
      gallery: { path: 'gallery', title: 'Foto', fields: [{ k: 'url', label: 'Imagem', type: 'file', accept: 'image/*', req: true }, { k: 'caption', label: 'Legenda' }, { k: 'album', label: 'Álbum', def: 'Investigação' }, { k: 'at', label: 'Data da foto', type: 'datetime' }, { k: 'filter', label: 'Aparência', type: 'select', options: [['none', 'Original'], ['vhs', 'VHS com carimbo REC'], ['noir', 'Noir'], ['night', 'Visão noturna'], ['sepia', 'Antiga'], ['grain', 'Granulada']] }, { k: 'meta.camera', label: 'Câmera (metadado)', def: 'Câmera traseira' }, { k: 'meta.local', label: 'Local (metadado)' }, { k: 'meta.coords', label: 'Coordenadas (metadado)' }, { k: 'meta.obs', label: 'Observação técnica' }, { k: 'hiddenNote', label: 'Detalhe oculto (aparece no modo investigação)', type: 'textarea', rows: 2 }, { k: 'hidden', label: 'Oculta (só no modo investigação)', type: 'check' }] },
      folders: { path: 'folders', title: 'Pasta', fields: [{ k: 'name', label: 'Nome', req: true }, { k: 'locked', label: 'Protegida por senha', type: 'check' }, { k: 'pass', label: 'Senha' }, { k: 'hint', label: 'Dica da senha' }, { k: 'hidden', label: 'Oculta (só no modo investigação)', type: 'check' }, { k: 'order', label: 'Ordem', type: 'number', def: 1 }] },
      files: { path: 'files', title: 'Arquivo', fields: [{ k: 'name', label: 'Nome do arquivo', req: true, ph: 'relatorio.txt' }, { k: 'kind', label: 'Tipo', type: 'select', options: [['text', 'Documento de texto'], ['image', 'Imagem'], ['audio', 'Áudio'], ['video', 'Vídeo'], ['pdf', 'PDF'], ['other', 'Outro']] }, { k: 'folder', label: 'Pasta', type: 'select', options: folders }, { k: 'text', label: 'Conteúdo (para documentos) ou transcrição (áudio)', type: 'textarea', rows: 7, help: '# título · **negrito** · - lista · [ ] tarefa · ||texto escondido|| vira pista' }, { k: 'url', label: 'Arquivo (imagem, áudio, vídeo, PDF)', type: 'file' }, { k: 'at', label: 'Data', type: 'datetime' }, { k: 'secret', label: 'Documento confidencial (carimbo)', type: 'check' }, { k: 'locked', label: 'Protegido por senha', type: 'check' }, { k: 'pass', label: 'Senha' }, { k: 'hint', label: 'Dica' }, { k: 'hidden', label: 'Oculto (só no modo investigação)', type: 'check' }] },
      pages: { path: 'web.pages', title: 'Página fictícia', plural: 'Páginas fictícias', wide: true, fields: [{ k: 'url', label: 'Endereço', req: true, ph: 'jornaldavila.com/caso' }, { k: 'title', label: 'Título', req: true }, { k: 'kind', label: 'Estilo', type: 'select', options: [['news', 'Notícia de jornal'], ['site', 'Site de empresa / fórum / blog']] }, { k: 'outlet', label: 'Nome do jornal (notícia)' }, { k: 'date', label: 'Data de publicação', type: 'datetime' }, { k: 'color', label: 'Cor do cabeçalho (site)', type: 'color', def: '#1f2937' }, { k: 'image', label: 'Imagem de destaque', type: 'file', accept: 'image/*' }, { k: 'body', label: 'Conteúdo', type: 'textarea', rows: 9, help: '[texto](outro-endereco.com) cria link · ||texto|| esconde uma pista' }, { k: 'keywords', label: 'Palavras-chave da busca', help: 'Termos que fazem a página aparecer nas pesquisas' }, { k: 'snippet', label: 'Resumo no resultado de busca' }, { k: 'priority', label: 'Prioridade na busca', type: 'number', def: 0 }, { k: 'noindex', label: 'Não aparece na busca (só pelo endereço)', type: 'check' }, { k: 'hidden', label: 'Fora do ar (404)', type: 'check' }] },
      notes: { path: 'notes', title: 'Nota', fields: [{ k: 'title', label: 'Título', req: true }, { k: 'body', label: 'Texto', type: 'textarea', rows: 7, help: 'Use [ ] e [x] para listas de tarefas' }, { k: 'pinned', label: 'Fixada no topo', type: 'check' }, { k: 'at', label: 'Data', type: 'datetime' }] },
      cal: { path: 'cal', title: 'Evento', fields: [{ k: 'title', label: 'Título', req: true }, { k: 'at', label: 'Data e hora (no relógio do celular)', type: 'datetime' }, { k: 'note', label: 'Descrição' }, { k: 'mystery', label: 'Compromisso misterioso (visual perturbador)', type: 'check' }, { k: 'remind', label: 'Lembrete: notificar quando chegar a hora', type: 'check' }] },
      recs: { path: 'recs', title: 'Gravação', fields: [{ k: 'title', label: 'Título', req: true }, { k: 'url', label: 'Arquivo de áudio (opcional)', type: 'file', accept: 'audio/*' }, { k: 'transcript', label: 'Transcrição (sem arquivo, é falada em voz sintética)', type: 'textarea' }, { k: 'dur', label: 'Duração (segundos)', type: 'number', def: 10 }, { k: 'at', label: 'Data', type: 'datetime' }, { k: 'found', label: 'Marcar como “encontrada”', type: 'check' }, { k: 'hidden', label: 'Oculta', type: 'check' }] },
      clues: { path: 'clues', title: 'Pista', fields: [{ k: 'title', label: 'Título', req: true }, { k: 'text', label: 'Descrição', type: 'textarea' }, { k: 'source', label: 'Origem', def: 'Mestre' }, { k: 'note', label: 'Anotação' }] },
    };
  }
  async crudEdit(key, id) {
    const s = this.schemas()[key]; const map = getp(this.ph, s.path) || {};
    const cur = id ? clone(map[id]) : {};
    const v = await this.form(`${id ? 'Editar' : 'Novo'}: ${s.title}`, s.fields, cur, { wide: s.wide });
    if (!v) return;
    const file = v.__file; delete v.__file;
    if (key === 'files' && file && !id) v.kind = v.kind && v.kind !== 'text' ? v.kind : fileKind(file.type, file.name);
    if (!id && !v.at && s.fields.some((f) => f.k === 'at')) v.at = Date.now();
    if (key === 'notes' || key === 'clues') { v.by = 'gm'; v.at ||= Date.now(); }
    const nid = id || uid(key[0]);
    const ids = id ? [this.phoneId] : this.target === 'all' ? this.targets() : [this.phoneId];
    await this.patch(setp(s.path, { [nid]: v }), ids);
    this.toast(id ? 'Salvo' : ids.length > 1 ? `Adicionado em ${ids.length} celulares` : 'Adicionado');
  }
  async crudDel(key, id) {
    const s = this.schemas()[key];
    if (!(await this.confirm(`Excluir este item (${s.title})?`, 'Excluir'))) return;
    await this.patch(setp(s.path, { [id]: null }));
  }
  list(key, items, row, { add = 'Adicionar', empty = 'Nada aqui ainda' } = {}) {
    return `<div class="panel"><div class="ph"><b>${esc(this.schemas()[key].plural || this.schemas()[key].title + 's')}</b><button class="btn sm" data-a="crud-add" data-k="${key}">${icon('plus')} ${esc(add)}</button></div>${items.length ? items.map((it) => `<div class="card">${row(it)}<div class="acts"><button class="ib" data-a="crud-edit" data-k="${key}" data-id="${esc(it.id)}" aria-label="Editar">${icon('edit')}</button><button class="ib" data-a="crud-del" data-k="${key}" data-id="${esc(it.id)}" aria-label="Excluir">${icon('trash')}</button></div></div>`).join('') : `<div class="empty sm">${esc(empty)}</div>`}</div>`;
  }

  sec_telefone() {
    const ph = this.ph;
    return `${this.h('Telefone e contatos', 'Histórico de chamadas, contatos e ligações simuladas.', `<button class="btn pri" data-a="ev" data-k="call">${icon('phone')} Simular ligação</button>`)}${this.whenBar()}
      <div class="cols2">${this.list('contacts', live(ph.contacts).sort((a, b) => String(a.name).localeCompare(b.name)), (c) => `<div class="ci">${avatar(c.avatar, c.unknown ? '?' : c.name)}<div><b>${esc(c.name)}</b><span>${esc(c.number)}${c.callScript?.length ? ` · atende com ${c.callScript.length} falas` : ' · não atende'}</span></div></div>`, { add: 'Contato' })}
      ${this.list('calls', live(ph.calls).sort((a, b) => b.at - a.at), (c) => `<div><b class="${c.dir === 'missed' ? 'red' : ''}">${esc(c.hidden ? 'Número oculto' : c.name)}</b><span>${esc({ in: 'Recebida', out: 'Efetuada', missed: 'Perdida' }[c.dir] || c.dir)} · ${esc(fmtDT(c.at))}${c.dur ? ' · ' + fmtDur(c.dur) : ''}</span></div>`, { add: 'Chamada' })}</div>`;
  }
  sec_galeria() {
    const g = live(this.ph.gallery).sort((a, b) => b.at - a.at);
    return `${this.h('Galeria', 'Fotos, álbuns, legendas e metadados fictícios. Use “Aparência” para parecer tirada na investigação.', `<label class="btn pri">${icon('upload')} Enviar várias fotos<input type="file" accept="image/*" multiple data-up="gallery" hidden></label><button class="btn" data-a="crud-add" data-k="gallery">${icon('plus')} Foto detalhada</button>`)}
      <div class="ggrid">${g.map((x) => `<div class="gcard"><div class="gimg f-${esc(x.filter || 'none')}"><img src="${esc(safeUrl(x.url))}" alt="" loading="lazy">${x.hidden ? '<span class="pill">oculta</span>' : ''}</div><div class="gcap"><b>${esc(x.caption || 'Sem legenda')}</b><span>${esc(x.album || '')} · ${esc(fmtDate(x.at))}</span></div><div class="acts"><button class="ib" data-a="send-photo" data-id="${esc(x.id)}" aria-label="Enviar por mensagem">${icon('send')}</button><button class="ib" data-a="crud-edit" data-k="gallery" data-id="${esc(x.id)}" aria-label="Editar">${icon('edit')}</button><button class="ib" data-a="crud-del" data-k="gallery" data-id="${esc(x.id)}" aria-label="Excluir">${icon('trash')}</button></div></div>`).join('') || '<div class="empty">Galeria vazia</div>'}</div>
      <details class="panel"><summary>Ilustrações de exemplo</summary><div class="ggrid sm">${Object.entries(SCENES).map(([k, u]) => `<button class="gcard pick" data-a="add-scene" data-k="${k}"><img src="${esc(u)}" alt=""><span>${esc(k)}</span></button>`).join('')}</div></details>`;
  }
  sec_arquivos() {
    const ph = this.ph;
    const fo = live(ph.folders, 'order');
    const name = (id) => ph.folders?.[id]?.name || 'Raiz';
    return `${this.h('Arquivos', 'Documentos, PDFs, imagens, áudios e vídeos. Pastas e arquivos podem ter senha.', `<label class="btn pri">${icon('upload')} Enviar arquivos<input type="file" multiple data-up="files" hidden></label>`)}
      <div class="cols2">${this.list('folders', fo, (f) => `<div><b>${icon('folder', 'sm')} ${esc(f.name)}</b><span>${f.locked ? `senha: <code>${esc(f.pass)}</code>` : 'aberta'}${f.hidden ? ' · oculta' : ''}</span></div>`, { add: 'Pasta' })}
      ${this.list('files', live(ph.files).sort((a, b) => b.at - a.at), (f) => `<div><b>${esc(f.name)}</b><span>${esc(name(f.folder))} · ${esc(f.kind)}${f.secret ? ' · <em class="conf">confidencial</em>' : ''}${f.locked ? ` · senha <code>${esc(f.pass)}</code>` : ''}${f.hidden ? ' · oculto' : ''}</span></div>`, { add: 'Documento' })}</div>`;
  }
  sec_internet() {
    const ph = this.ph; const d = ph.dev || {};
    const hist = live(ph.web?.history).sort((a, b) => b.at - a.at).slice(0, 15);
    return `${this.h('Internet', 'Notícias falsas, sites de empresas, fóruns e resultados de busca personalizados.')}
      <div class="panel inline-form"><label>Nome do buscador<input data-dev="engine" value="${esc(d.engine || 'Vigia')}"></label><label class="grow">Texto da página não encontrada<input data-dev="web404" value="${esc(d.web404 || '')}"></label></div>
      <div class="cols2">${this.list('pages', live(ph.web?.pages).sort((a, b) => (b.priority || 0) - (a.priority || 0)), (p) => `<div><b>${esc(p.title)}</b><span>${esc(p.url)} · ${p.kind === 'news' ? 'notícia' : 'site'}${p.hidden ? ' · fora do ar' : ''}${p.noindex ? ' · fora da busca' : ''}</span></div>`, { add: 'Página' })}
      <div class="panel"><div class="ph"><b>Histórico de navegação</b><button class="lnk" data-a="hist-add">+ Adicionar entrada</button></div>${hist.map((h) => `<div class="card"><div><b>${esc(h.title || h.url)}</b><span>${esc(h.url)} · ${esc(fmtDT(h.at))}</span></div><button class="ib" data-a="hist-del" data-id="${esc(h.id)}" aria-label="Remover">${icon('trash')}</button></div>`).join('') || '<div class="empty sm">Vazio</div>'}</div></div>`;
  }
  sec_notas() {
    const ns = live(this.ph.notes).sort((a, b) => b.at - a.at);
    const gm = ns.filter((n) => n.by === 'gm'), pl = ns.filter((n) => n.by !== 'gm');
    return `${this.h('Notas', 'Envie pistas escritas e listas. As anotações do jogador aparecem ao lado.')}
      <div class="cols2">${this.list('notes', gm, (n) => `<div><b>${n.pinned ? icon('pin', 'sm') : ''} ${esc(n.title)}</b><span>${esc(String(n.body).slice(0, 90))}</span></div>`, { add: 'Nota' })}
      <div class="panel"><div class="ph"><b>Escritas pelo jogador</b><span class="muted">${pl.length}</span></div>${pl.map((n) => `<div class="card"><div><b>${esc(n.title || 'Sem título')}</b><span class="pre">${esc(n.body)}</span><span>${esc(fmtDT(n.at))}</span></div><button class="ib" data-a="crud-del" data-k="notes" data-id="${esc(n.id)}" aria-label="Excluir">${icon('trash')}</button></div>`).join('') || '<div class="empty sm">O jogador ainda não escreveu nada</div>'}</div></div>`;
  }
  sec_calendario() {
    return `${this.h('Calendário', 'Datas importantes, lembretes e compromissos misteriosos.')}${this.list('cal', live(this.ph.cal).sort((a, b) => a.at - b.at), (e) => `<div><b class="${e.mystery ? 'red' : ''}">${esc(e.title)}</b><span>${esc(fmtDT(e.at))}${e.remind ? ' · lembrete' + (e.reminded ? ' (disparado)' : '') : ''}${e.by === 'player' ? ' · criado pelo jogador' : ''}${e.note ? ' · ' + esc(e.note) : ''}</span></div>`, { add: 'Evento' })}`;
  }
  sec_gravador() {
    return `${this.h('Gravador', 'Gravações encontradas, mensagens de voz e o que o jogador gravou.')}${this.list('recs', live(this.ph.recs).sort((a, b) => b.at - a.at), (r) => `<div><b>${esc(r.title)}</b><span>${r.by === 'player' ? 'gravada pelo jogador · ' : ''}${esc(fmtDT(r.at))}${r.transcript ? ' · “' + esc(r.transcript.slice(0, 60)) + '”' : ''}</span>${safeUrl(r.url) ? `<audio controls src="${esc(safeUrl(r.url))}"></audio>` : ''}</div>`, { add: 'Gravação' })}`;
  }
  sec_pistas() {
    const cs = live(this.ph.clues).sort((a, b) => b.at - a.at);
    return `${this.h('Pistas', 'Tudo que o jogador marcou ou revelou, mais as pistas que você enviar.', `<label class="tg"><input type="checkbox" data-dev-check="investigation" ${this.ph.dev?.investigation ? 'checked' : ''}> Modo investigação ligado</label>`)}
      ${this.list('clues', cs, (c) => `<div><b>${esc(c.title)}</b><span>${c.by === 'gm' ? 'enviada por você' : 'descoberta pelo jogador'} · ${esc(c.source || '')} · ${esc(fmtDT(c.at))}</span>${c.text ? `<span class="pre">${esc(c.text)}</span>` : ''}</div>`, { add: 'Pista' })}`;
  }

  // ===== Aparelho =====
  sec_aparelho() {
    const ph = this.ph, d = ph.dev || {}, pm = d.perm || {};
    const sel = (k, opts, v) => `<select data-dev="${k}">${opts.map(([a, b]) => `<option value="${esc(a)}" ${String(v) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    const chk = (k, l, v) => `<label class="tg"><input type="checkbox" data-dev-check="${k}" ${v ? 'checked' : ''}> ${esc(l)}</label>`;
    return `${this.h('Aparelho', `Alterações valem na hora para <b>${esc(ph.playerName)}</b>.`)}
      <div class="cols2">
      <div class="panel form-grid"><div class="ph"><b>Identidade</b></div>
        <label>Modelo visual${sel('model', MODELS, d.model)}</label>
        <label>Nome do aparelho<input data-dev="name" value="${esc(d.name || '')}"></label>
        <label>Proprietário<input data-dev="ownerName" value="${esc(d.ownerName || '')}"></label>
        <label>Número fictício<input data-ph="number" value="${esc(ph.number || '')}"></label>
        <label>Operadora<input data-dev="carrier" value="${esc(d.carrier || '')}"></label>
        <label>Nome do sistema<input data-dev="osName" value="${esc(d.osName || '')}"></label>
        <label>Foto de perfil ${safeUrl(d.avatar) ? `<img class="fprev sm" src="${esc(safeUrl(d.avatar))}" alt="">` : ''}<input type="file" accept="image/*" data-devfile="avatar"></label></div>
      <div class="panel form-grid"><div class="ph"><b>Bloqueio</b></div>
        <label>Tipo de desbloqueio${sel('lockType', [['swipe', 'Deslizar (sem senha)'], ['pin', 'PIN numérico'], ['password', 'Senha'], ['pattern', 'Padrão (desenho)']], d.lockType)}</label>
        <label>Senha / PIN / padrão<input data-dev="lockCode" value="${esc(d.lockCode || '')}" placeholder="${d.lockType === 'pattern' ? 'Ex.: 14789 (pontos 1–9)' : ''}"></label>
        <label>Dica exibida<input data-dev="lockHint" value="${esc(d.lockHint || '')}"></label>
        <label>Mensagem de erro personalizada<input data-dev="errorMsg" value="${esc(d.errorMsg || '')}"></label>
        <label class="full">Mensagem na tela bloqueada<input data-dev="lockMsg" value="${esc(d.lockMsg || '')}" placeholder="Ex.: EU SEI ONDE VOCÊ ESTÁ"></label>
        <div class="full row-btns"><button class="btn sm" data-a="ev" data-k="lock">${icon('lock')} Bloquear agora</button><button class="btn sm" data-a="ev" data-k="unlock">${icon('unlock')} Desbloquear agora</button></div></div>
      <div class="panel form-grid"><div class="ph"><b>Papéis de parede</b></div>
        <label>Tela inicial — modelo${sel('wallHomeP', WALL_OPTS, '')}</label><label>Tela inicial — enviar<input type="file" accept="image/*" data-devfile="wallHome"></label>
        <label>Bloqueio — modelo${sel('wallLockP', WALL_OPTS, '')}</label><label>Bloqueio — enviar<input type="file" accept="image/*" data-devfile="wallLock"></label>
        <div class="walls full">${safeUrl(d.wallHome) ? `<figure><img src="${esc(safeUrl(d.wallHome))}" alt=""><figcaption>Início</figcaption></figure>` : ''}${safeUrl(d.wallLock) ? `<figure><img src="${esc(safeUrl(d.wallLock))}" alt=""><figcaption>Bloqueio</figcaption></figure>` : ''}</div></div>
      <div class="panel form-grid"><div class="ph"><b>Estado</b></div>
        <label>Bateria (%)<input type="number" min="0" max="100" data-dev="battery" value="${esc(d.battery ?? 80)}"></label>
        <label>Sinal (0 a 4 barras)<input type="range" min="0" max="4" data-dev="signal" value="${esc(d.signal ?? 4)}"></label>
        <div class="full chks">${chk('charging', 'Carregando', d.charging)}${chk('airplane', 'Modo avião', d.airplane)}${chk('wifi', 'Wi-Fi', d.wifi)}${chk('bt', 'Bluetooth', d.bt)}${chk('notif', 'Notificações', d.notif !== false)}${chk('dark', 'Modo escuro', d.dark !== false)}${chk('investigation', 'Modo investigação', d.investigation)}</div>
        <label>Relógio${sel('clockMode', [['real', 'Horário real'], ['manual', 'Horário fictício']], d.clock?.manual ? 'manual' : 'real')}</label>
        <label>Data e hora fictícias<input type="datetime-local" data-clock value="${toLocalInput(d.clock?.manual ? d.clock.base + (Date.now() - d.clock.setAt) : Date.now())}"></label>
        <div class="full row-btns"><button class="btn sm" data-a="ev" data-k="${d.power === 'off' ? 'on' : 'off'}">${icon('power')} ${d.power === 'off' ? 'Ligar' : 'Desligar'}</button><button class="btn sm" data-a="ev" data-k="reboot">${icon('refresh')} Reiniciar</button></div></div>
      <div class="panel form-grid"><div class="ph"><b>O que o jogador pode alterar</b></div>
        <div class="full chks">${[['wifi', 'Wi-Fi'], ['bt', 'Bluetooth'], ['airplane', 'Modo avião'], ['dark', 'Modo escuro'], ['brightness', 'Brilho'], ['volume', 'Volume'], ['notif', 'Notificações'], ['ringtone', 'Toque'], ['password', 'Senha de bloqueio'], ['investigation', 'Modo investigação']].map(([k, l]) => `<label class="tg"><input type="checkbox" data-perm="${k}" ${pm[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
      </div>`;
  }
  sec_visual() {
    const d = this.ph.dev || {};
    const sel = (k, opts, v) => `<select data-dev="${k}">${opts.map(([a, b]) => `<option value="${esc(a)}" ${String(v) === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
    return `${this.h('Personalização', 'Tema, fontes, ícones, sons e textos do sistema.')}
      <div class="cols2"><div class="panel form-grid"><div class="ph"><b>Tema</b></div>
        <label>Cor de destaque<input type="color" data-dev="accent" value="${esc(d.accent || '#c8463c')}"></label>
        <label>Fonte do sistema${sel('font', FONTS.map((f) => [f, f]), d.font)}</label>
        <label>Estilo dos ícones${sel('iconStyle', [['rounded', 'Arredondado'], ['circle', 'Circular'], ['square', 'Quadrado'], ['glass', 'Vidro']], d.iconStyle)}</label>
        <label>Layout da tela inicial${sel('layout', [['grid', '4 colunas'], ['compact', '5 colunas (compacto)']], d.layout)}</label>
        <label>Brilho (%)<input type="range" min="15" max="100" data-dev="brightness" value="${esc(d.brightness ?? 100)}"></label>
        <label>Volume (%)<input type="range" min="0" max="100" data-dev="volume" value="${esc(d.volume ?? 70)}"></label></div>
      <div class="panel form-grid"><div class="ph"><b>Sons</b></div>
        <label>Toque de chamada${sel('ringtone', RINGS, d.ringtone)}</label>
        <label>Som de notificação${sel('notifSound', RINGS, d.notifSound)}</label>
        <div class="full row-btns"><button class="btn sm" data-a="hear" data-k="ring">${icon('play')} Ouvir toque</button><button class="btn sm" data-a="hear" data-k="notif">${icon('play')} Ouvir notificação</button><button class="btn sm" data-a="hear" data-k="urgent">${icon('play')} Ouvir alerta urgente</button></div>
        <div class="ph full"><b>Textos do sistema</b></div>
        <label>Texto na tela de carregamento<input data-dev="bootText" value="${esc(d.bootText || '')}" placeholder="Ex.: Sincronizando com o Véu…"></label>
        <label>Nome do sistema<input data-dev="osName" value="${esc(d.osName || '')}"></label></div></div>`;
  }
  sec_apps() {
    const apps = live(this.ph.apps, 'order');
    return `${this.h('Aplicativos', 'Renomeie, troque ícones e cores, reordene, esconda apps secretos e crie apps novos.', `<button class="btn pri" data-a="app-new">${icon('plus')} Novo app</button><button class="btn" data-a="app-reset">Restaurar padrão</button>`)}
      <div class="panel">${apps.map((a, i) => `<div class="approw ${a.hidden ? 'hid' : ''}"><span class="aico" style="--c:${esc(a.color)}">${icon(a.icon)}</span>
        <input data-app="${esc(a.id)}" data-f="name" value="${esc(a.name)}" aria-label="Nome">
        <select data-app="${esc(a.id)}" data-f="icon" aria-label="Ícone">${ICON_NAMES.map((n) => `<option ${n === a.icon ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input type="color" data-app="${esc(a.id)}" data-f="color" value="${esc(a.color || '#555555')}" aria-label="Cor">
        <span class="muted sm">${esc(APP_TYPES[a.type] || a.type)}</span>
        <label class="tg"><input type="checkbox" data-app="${esc(a.id)}" data-f="hidden" ${a.hidden ? 'checked' : ''}> Secreto</label>
        <span class="acts"><button class="ib" data-a="app-mv" data-id="${esc(a.id)}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">${icon('back')}</button><button class="ib" data-a="app-mv" data-id="${esc(a.id)}" data-d="1" ${i === apps.length - 1 ? 'disabled' : ''} aria-label="Descer">${icon('fwd')}</button>${a.type === 'page' ? `<button class="ib" data-a="app-page" data-id="${esc(a.id)}" aria-label="Editar conteúdo">${icon('edit')}</button>` : ''}<button class="ib" data-a="app-del" data-id="${esc(a.id)}" aria-label="Excluir">${icon('trash')}</button></span></div>`).join('')}</div>
      <p class="muted sm">Apps marcados como “Secreto” não aparecem para o jogador até você desmarcar — perfeito para revelar um aplicativo no momento certo.</p>`;
  }
  sec_registro() {
    const f = this.logFilter || '';
    const all = Object.entries(this.logs).filter(([id]) => !f || id === f).flatMap(([id, l]) => l.map((x) => ({ ...x, pid: id }))).sort((a, b) => b.at - a.at);
    return `${this.h('Registro de ações', 'Tudo que os jogadores fazem: desbloqueios, senhas tentadas, apps abertos, pesquisas, ligações, pistas.', `<select data-logf aria-label="Filtrar"><option value="">Todos os jogadores</option>${this.phones.filter((p) => !p.npc).map((p) => `<option value="${esc(p.id)}" ${f === p.id ? 'selected' : ''}>${esc(p.playerName)}</option>`).join('')}</select>${f ? `<button class="btn" data-a="log-clear" data-id="${esc(f)}">Limpar</button>` : ''}`)}
      <div class="panel logs">${all.map((l) => this.logRow(l)).join('') || '<div class="empty">Nada registrado ainda</div>'}</div>`;
  }
  sec_backup() {
    return `${this.h('Backup e segurança', 'Exporte a campanha inteira, importe em outra sala e proteja o painel.')}
      <div class="cols2"><div class="panel"><div class="ph"><b>Exportar</b></div><p class="muted sm">Salva a sala, todos os celulares, mensagens e eventos programados em um arquivo JSON.</p>
        <div class="row-btns"><button class="btn pri" data-a="exp" data-k="room">${icon('download')} Baixar campanha</button><button class="btn" data-a="exp" data-k="roomcopy">${icon('copy')} Copiar JSON</button><button class="btn" data-a="exp" data-k="phone">${icon('download')} Baixar só este celular</button></div></div>
      <div class="panel"><div class="ph"><b>Importar</b></div><p class="muted sm">Um backup de campanha cria uma nova sala. Um backup de celular substitui o conteúdo do celular selecionado.</p>
        <label class="btn">${icon('upload')} Escolher arquivo<input type="file" accept="application/json,.json" data-imp hidden></label>
        <textarea data-keep="impt" id="impt" rows="4" placeholder="…ou cole o JSON aqui"></textarea><button class="btn" data-a="imp-text">Importar texto colado</button></div>
      <div class="panel form-grid"><div class="ph"><b>Senha do painel</b></div><p class="muted sm full">Pedida sempre que alguém abrir a Central do mestre neste site.</p><form data-f="mpass" class="full inline-form"><label class="grow">Nova senha<input type="password" id="mp1" autocomplete="new-password"></label><button class="btn pri" type="submit">Alterar</button></form></div>
      <div class="panel"><div class="ph"><b>Armazenamento</b></div><p class="muted sm">Motor em uso: <b>${esc(this.store.label)}</b>.${this.store.kind === 'local' ? ' Os dados ficam só neste navegador — ótimo para testar com abas. Para jogar com vários aparelhos, configure o Firebase (veja o README).' : ' Sincronização em tempo real entre aparelhos.'}</p></div></div>`;
  }

  // ---------- eventos ----------
  async onClick(e) {
    const el = e.target.closest('[data-a]'); if (!el || !this.root.contains(el) || el.closest('#mdl')) return;
    const a = el.dataset.a, id = el.dataset.id, k = el.dataset.k;
    Sound.unlock();
    switch (a) {
      case 'go': return this.go(k);
      case 'exit': return this.onExit?.();
      case 'navopen': return this.root.classList.toggle('nav-open');
      case 'prevopen': return this.root.classList.add('prev-open');
      case 'prevx': return this.root.classList.remove('prev-open');
      case 'prevlive': this.livePhone = !this.livePhone; return this.mountPreview();
      case 'selph': this.selectPhone(id); if (this.sec === 'sala') this.go('eventos'); return;
      case 'tgt': this.target = k; return this.render();
      case 'when': this.when.mode = k; if (k === 'at' && !this.when.at) this.when.at = toLocalInput(Date.now() + 600000); return this.render();
      case 'copy': try { await navigator.clipboard.writeText(el.dataset.t); this.toast('Copiado'); } catch { this.form('Copie o texto', [{ k: 't', label: 'Texto', type: 'textarea', def: el.dataset.t }], {}, { submit: 'Fechar' }); } return;
      case 'room-new': { const v = await this.form('Nova sala', this.roomFields(), { code: roomCode(), joinMode: 'demo' }); if (v) await this.saveRoom(null, v); return; }
      case 'room-edit': { const r = this.rooms.find((x) => x.id === id); const v = await this.form('Editar sala', this.roomFields(), { ...r }); if (v) await this.saveRoom(id, v); return; }
      case 'room-open': this.roomId = id; $('#room-sel', this.root).value = id; this.watchRoom(); return this.render();
      case 'room-demo': return this.createDemoRoom();
      case 'room-del': {
        if (!(await this.confirm('Excluir a sala e TODOS os celulares dela?', 'Excluir sala'))) return;
        const phones = await this.store.list(P.phones, { where: [['roomId', '==', id]] });
        for (const p of phones) await this.deletePhone(p._id);
        await this.store.del(P.room(id)); this.toast('Sala excluída'); return;
      }
      case 'ph-test': {
        const v = await this.form('Celular de teste', [{ k: 'name', label: 'Nome do personagem', def: 'Agente de teste' }, { k: 'mode', label: 'Conteúdo', type: 'select', options: [['demo', 'Demonstração completa'], ['blank', 'Vazio']] }]); if (!v) return;
        const pid = 'test-' + uid(); await this.createPhone(pid, v.name, v.mode); this.selectPhone(pid); return;
      }
      case 'npc-new': {
        const v = await this.form('Novo celular preparado', [{ k: 'name', label: 'De quem é o celular', def: 'Celular encontrado' }, { k: 'code', label: 'Código de resgate', def: roomCode().slice(0, 5) }, { k: 'mode', label: 'Começar com', type: 'select', options: [['blank', 'Vazio'], ['demo', 'Conteúdo de demonstração']] }]); if (!v) return;
        const pid = 'npc-' + uid(); await this.createPhone(pid, v.name, v.mode, { npc: true, claimCode: String(v.code || '').toUpperCase() }); this.selectPhone(pid); return;
      }
      case 'npc-apply': {
        const tpl = this.phones.find((p) => p.id === id); const players = this.phones.filter((p) => !p.npc);
        if (!players.length) return this.toast('Nenhum jogador na sala');
        const v = await this.form(`Aplicar “${tpl.playerName}” a…`, [{ k: 'pid', label: 'Jogador', type: 'select', options: players.map((p) => [p.id, p.playerName]) }, { type: 'note', label: 'O conteúdo atual do celular do jogador será substituído.' }], {}, { submit: 'Aplicar', danger: true });
        if (!v) return; const p = players.find((x) => x.id === v.pid); await this.provisionFrom({ ...p, playerName: p.playerName }, tpl); this.toast('Celular aplicado'); return;
      }
      case 'prov': {
        const p = this.phones.find((x) => x.id === id); const tpls = this.phones.filter((x) => x.npc);
        const v = await this.form(`Liberar aparelho de ${p.playerName}`, [{ k: 'src', label: 'Conteúdo', type: 'select', options: [['demo', 'Demonstração'], ['blank', 'Vazio'], ...tpls.map((t) => ['t:' + t.id, 'Modelo: ' + t.playerName])] }], {}, { submit: 'Liberar' });
        if (!v) return;
        if (v.src.startsWith('t:')) await this.provisionFrom(p, tpls.find((t) => 't:' + t.id === v.src));
        else await this.createPhone(id, p.playerName, v.src, { owner: p.owner || id });
        this.toast('Aparelho liberado'); return;
      }
      case 'ph-edit': {
        const p = this.phones.find((x) => x.id === id);
        const v = await this.form('Editar jogador', [{ k: 'playerName', label: 'Nome do jogador / personagem', req: true }, { k: 'number', label: 'Número de telefone fictício' }], { ...p });
        if (v) await this.store.patch(P.phone(id), { playerName: v.playerName, number: v.number }); return;
      }
      case 'ph-reset': {
        const p = this.phones.find((x) => x.id === id);
        if (!(await this.confirm(`Recarregar o conteúdo de demonstração em “${p.playerName}”? Tudo o que estiver nele será apagado.`, 'Recarregar'))) return;
        await this.createPhone(id, p.playerName, 'demo', { owner: p.owner || id, npc: p.npc, claimCode: p.claimCode, number: p.number }); this.toast('Celular recarregado'); return;
      }
      case 'ph-del': { if (!(await this.confirm('Remover este celular e todo o seu conteúdo?', 'Remover'))) return; await this.deletePhone(id); return; }
      case 'ev': return this.runEv(k);
      case 'ev-cancel': await this.store.del(P.ev(this.phoneId, id)); return this.toast('Cancelado');
      case 'msg-cancel': await this.store.del(P.msg(this.phoneId, id)); return this.toast('Mensagem cancelada');
      case 'conv-new': return this.convForm(null);
      case 'conv-edit': return this.convForm(id);
      case 'conv-open': this.convId = id; this._scrollChat = true; return this.render();
      case 'conv-back': this.convId = null; return this.render();
      case 'conv-del': {
        if (!(await this.confirm('Excluir a conversa e as mensagens?', 'Excluir'))) return;
        for (const m of this.msgs.filter((x) => x.conv === id)) await this.store.del(P.msg(this.phoneId, m.id));
        await this.patch({ convs: { [id]: null } }); this.convId = null; return;
      }
      case 'typing-now': return this.event('typing', { conv: this.convId, secs: 6 }, [this.phoneId]);
      case 'msg-tdel': { const m = this.msgs.find((x) => x.id === id); await this.store.patch(P.msg(this.phoneId, id), { deleted: !m?.deleted }); return; }
      case 'msg-rm': await this.store.del(P.msg(this.phoneId, id)); return;
      case 'crud-add': return this.crudEdit(k, null);
      case 'crud-edit': return this.crudEdit(k, id);
      case 'crud-del': return this.crudDel(k, id);
      case 'add-scene': { await this.patch({ gallery: { [uid('g')]: { url: SCENES[k], caption: '', album: 'Investigação', at: Date.now(), filter: 'none', meta: { camera: 'Câmera traseira' } } } }, this.target === 'all' ? this.targets() : [this.phoneId]); return this.toast('Foto adicionada'); }
      case 'send-photo': {
        const g = this.ph.gallery?.[id]; const convs = live(this.ph.convs); if (!convs.length) return this.toast('Crie uma conversa');
        const v = await this.form('Enviar foto por mensagem', [{ k: 'conv', label: 'Conversa', type: 'select', options: convs.map((c) => [c.id, this.convTitle(c)]) }, { k: 'text', label: 'Legenda' }]); if (!v) return;
        const c = this.ph.convs[v.conv];
        return this.sendMsgTo({ convId: v.conv, conv: { contactId: c.contactId, title: c.title || '', avatar: c.avatar || '', anon: !!c.anon, noReply: !!c.noReply }, msg: { from: 'npc', kind: 'image', url: g.url, text: v.text || '' } });
      }
      case 'hist-add': { const v = await this.form('Entrada no histórico', [{ k: 'url', label: 'Endereço', req: true }, { k: 'title', label: 'Título' }, { k: 'at', label: 'Quando', type: 'datetime' }]); if (v) await this.patch({ web: { history: { [uid('h')]: v } } }); return; }
      case 'hist-del': return this.patch({ web: { history: { [id]: null } } });
      case 'hear': if (k === 'ring') Sound.play('ring', this.ph.dev?.ringtone); else if (k === 'notif') Sound.play('notif', this.ph.dev?.notifSound); else Sound.play('urgent'); return;
      case 'app-new': {
        const v = await this.form('Novo aplicativo', [{ k: 'name', label: 'Nome', req: true }, { k: 'type', label: 'Funciona como', type: 'select', options: Object.entries(APP_TYPES).map(([a, b]) => [a, b]), def: 'page' }, { k: 'icon', label: 'Ícone', type: 'select', options: ICON_NAMES.map((n) => [n, n]), def: 'eye' }, { k: 'color', label: 'Cor', type: 'color', def: '#5a1010' }, { k: 'content', label: 'Conteúdo (para “Página personalizada”)', type: 'textarea', rows: 6 }, { k: 'hidden', label: 'Começar escondido (app secreto)', type: 'check', def: true }]);
        if (!v) return; const order = Math.max(0, ...live(this.ph.apps).map((x) => x.order || 0)) + 1;
        return this.patch({ apps: { [uid('app')]: { ...v, order } } }, this.target === 'all' ? this.targets() : [this.phoneId]);
      }
      case 'app-page': { const ap = this.ph.apps[id]; const v = await this.form(`Conteúdo de ${ap.name}`, [{ k: 'content', label: 'Conteúdo', type: 'textarea', rows: 12, help: '# título · **negrito** · ||segredo|| · [link](endereco.com)' }], { content: ap.content || '' }, { wide: true }); if (v) await this.patch({ apps: { [id]: { content: v.content } } }); return; }
      case 'app-del': if (!(await this.confirm(`Excluir o app “${this.ph.apps[id]?.name}”?`, 'Excluir'))) return; return this.patch({ apps: { [id]: null } });
      case 'app-reset': if (!(await this.confirm('Restaurar os apps padrão? Apps personalizados continuam.', 'Restaurar'))) return; return this.patch({ apps: defaultApps() });
      case 'app-mv': {
        const apps = live(this.ph.apps, 'order'); const i = apps.findIndex((x) => x.id === id); const j = i + Number(el.dataset.d); if (j < 0 || j >= apps.length) return;
        [apps[i], apps[j]] = [apps[j], apps[i]]; const upd = {}; apps.forEach((x, n) => (upd[x.id] = { order: n + 1 })); return this.patch({ apps: upd });
      }
      case 'log-clear': { if (!(await this.confirm('Apagar o registro deste jogador?', 'Apagar'))) return; for (const l of this.logs[id] || []) await this.store.del(P.log(id, l._id)); return; }
      case 'exp': return this.exportData(k);
      case 'imp-text': { const t = $('#impt', this.root).value.trim(); if (t) this.importData(t); return; }
    }
  }
  async createPhone(pid, name, mode, extra = {}) {
    const base = mode === 'demo' ? demoPhone({ owner: extra.owner ?? pid, roomId: this.roomId, playerName: name }) : blankPhone({ owner: extra.owner ?? pid, roomId: this.roomId, playerName: name });
    if (extra.number) base.number = extra.number;
    const old = await this.store.list(P.msgs(pid)); for (const m of old) await this.store.del(P.msg(pid, m._id));
    await this.store.set(P.phone(pid), { ...base, pending: false, ...Object.fromEntries(Object.entries(extra).filter(([k, v]) => v !== undefined && k !== 'number')) });
    if (mode === 'demo') for (const m of demoMessages()) await this.store.set(P.msg(pid, uid('m')), m);
  }
  async deletePhone(id) {
    for (const col of [P.msgs(id), P.evs(id), P.logs(id)]) { const l = await this.store.list(col); for (const d of l) await this.store.del(`${col}/${d._id}`); }
    await this.store.del(P.phone(id));
    if (this.phoneId === id) this.selectPhone(null);
  }
  async onChange(e) {
    const el = e.target; if (el.closest('#mdl')) return;
    if (el.id === 'room-sel') { this.roomId = el.value; this.watchRoom(); return this.render(); }
    if (el.dataset.dev) {
      const k = el.dataset.dev;
      if (k === 'wallHomeP' || k === 'wallLockP') { if (!el.value) return; return this.patch({ dev: { [k.slice(0, -1)]: WALLPAPERS[el.value] } }).then(() => this.toast('Papel de parede alterado')); }
      if (k === 'clockMode') { const inp = this.root.querySelector('[data-clock]'); return this.patch({ dev: { clock: { manual: el.value === 'manual', base: fromLocalInput(inp?.value), setAt: Date.now() } } }); }
      let v = el.value; if (el.type === 'number' || el.type === 'range') v = Number(v);
      return this.patch({ dev: { [k]: v } });
    }
    if (el.dataset.clock !== undefined) return this.patch({ dev: { clock: { manual: true, base: fromLocalInput(el.value), setAt: Date.now() } } }).then(() => this.render());
    if (el.dataset.devCheck) return this.patch({ dev: { [el.dataset.devCheck]: el.checked } });
    if (el.dataset.perm) return this.patch({ dev: { perm: { [el.dataset.perm]: el.checked } } });
    if (el.dataset.ph) return this.store.patch(P.phone(this.phoneId), { [el.dataset.ph]: el.value });
    if (el.dataset.app) { const v = el.type === 'checkbox' ? el.checked : el.value; return this.patch({ apps: { [el.dataset.app]: { [el.dataset.f]: v } } }); }
    if (el.dataset.o) { this.msgOpts[el.dataset.o] = el.type === 'checkbox' ? el.checked : el.value; if (el.dataset.o === 'kind') this.render(); return; }
    if (el.dataset.w) { this.when[el.dataset.w] = el.value; return; }
    if (el.dataset.logf !== undefined) { this.logFilter = el.value; return this.render(); }
    if (el.dataset.devfile) { const f = el.files?.[0]; if (!f) return; this.toast('Enviando…'); try { const url = await this.store.upload(f); await this.patch({ dev: { [el.dataset.devfile]: url } }); this.toast('Imagem aplicada'); } catch (err) { this.toast(err.message); } return; }
    if (el.dataset.up) {
      const files = [...(el.files || [])]; if (!files.length) return;
      this.toast(`Enviando ${files.length} arquivo(s)…`);
      const upd = {};
      for (const f of files) {
        try {
          const url = await this.store.upload(f);
          if (el.dataset.up === 'gallery') upd[uid('g')] = { url, caption: '', album: 'Recebidas', at: f.lastModified || Date.now(), filter: 'none', meta: { camera: 'Câmera traseira' } };
          else { const kind = fileKind(f.type, f.name); upd[uid('f')] = { name: f.name, kind, url, folder: '', at: Date.now(), text: '', secret: false, locked: false, pass: '' }; }
        } catch (err) { this.toast(`${f.name}: ${err.message}`); }
      }
      await this.patch(el.dataset.up === 'gallery' ? { gallery: upd } : { files: upd }, this.target === 'all' ? this.targets() : [this.phoneId]);
      this.toast('Concluído'); return;
    }
    if (el.dataset.imp !== undefined) { const f = el.files?.[0]; if (f) this.importData(await f.text()); }
  }
  onInput(e) {
    const el = e.target;
    if (el.dataset.dev && el.tagName === 'INPUT' && (el.type === 'text' || !el.type)) { clearTimeout(this.devT); const k = el.dataset.dev, v = el.value; this.devT = setTimeout(() => this.patch({ dev: { [k]: v } }), 600); }
    if (el.dataset.app && el.dataset.f === 'name') { clearTimeout(this.appT); const id = el.dataset.app, v = el.value; this.appT = setTimeout(() => this.patch({ apps: { [id]: { name: v } } }), 600); }
  }
  async onSubmit(form) {
    if (form.dataset.f === 'sendmsg') return this.sendFromComposer(form);
    if (form.dataset.f === 'mpass') { const v = $('#mp1', form).value; if (v.length < 4) return this.toast('Use ao menos 4 caracteres'); await this.store.patch(P.master, { passHash: await sha(v) }); $('#mp1', form).value = ''; this.toast('Senha do painel alterada'); }
  }

  // ---------- backup ----------
  async exportData(kind) {
    try {
      let data, name;
      if (kind === 'phone') {
        if (!this.ph) return this.toast('Selecione um celular');
        const msgs = await this.store.list(P.msgs(this.phoneId));
        const ph = clone(this.ph); delete ph._id; delete ph.id;
        data = { rvp: 'phone', v: 1, phone: ph, msgs }; name = `celular-${slug(this.ph.playerName)}.json`;
      } else {
        const r = this.room(); if (!r) return;
        const phones = [];
        for (const p of this.phones) { const msgs = await this.store.list(P.msgs(p.id)); const evs = (await this.store.list(P.evs(p.id))).filter((e) => !e.done); const ph = clone(p); delete ph._id; delete ph.id; phones.push({ id: p.id, phone: ph, msgs, evs }); }
        const room = clone(r); delete room._id; delete room.id;
        data = { rvp: 'room', v: 1, exportedAt: Date.now(), room, phones }; name = `campanha-${slug(r.name)}.json`;
      }
      const text = JSON.stringify(data);
      if (kind === 'roomcopy') { try { await navigator.clipboard.writeText(text); this.toast('JSON copiado'); } catch { this.form('Copie o JSON', [{ k: 't', label: 'Backup', type: 'textarea', rows: 10, def: text }], {}, { submit: 'Fechar' }); } return; }
      await this.store.download(name, text); this.toast('Arquivo gerado');
    } catch (e) { this.toast(e.message || 'Falha ao exportar'); }
  }
  async importData(text) {
    let d; try { d = JSON.parse(text); } catch { return this.toast('JSON inválido'); }
    try {
      if (d.rvp === 'phone') {
        if (!this.ph) return this.toast('Selecione o celular que vai receber o backup');
        if (!(await this.confirm(`Substituir o conteúdo de “${this.ph.playerName}”?`, 'Substituir'))) return;
        const keep = { owner: this.ph.owner, roomId: this.roomId, playerName: this.ph.playerName, npc: this.ph.npc, claimCode: this.ph.claimCode };
        const old = await this.store.list(P.msgs(this.phoneId)); for (const m of old) await this.store.del(P.msg(this.phoneId, m._id));
        await this.store.set(P.phone(this.phoneId), { ...d.phone, ...Object.fromEntries(Object.entries(keep).filter(([, v]) => v !== undefined)), pending: false });
        for (const m of d.msgs || []) { const id = m._id || uid('m'); delete m._id; await this.store.set(P.msg(this.phoneId, id), m); }
        return this.toast('Celular importado');
      }
      if (d.rvp === 'room') {
        const rid = uid('r'); const room = { ...d.room, createdAt: Date.now(), name: d.room.name + ' (importada)' };
        if (this.rooms.some((x) => x.code === room.code)) room.code = roomCode();
        await this.store.set(P.room(rid), room);
        for (const p of d.phones || []) {
          const pid = p.phone.npc ? 'npc-' + uid() : p.id.startsWith('test-') ? p.id : p.id;
          await this.store.set(P.phone(pid), { ...p.phone, roomId: rid });
          for (const m of p.msgs || []) { const id = m._id || uid('m'); delete m._id; await this.store.set(P.msg(pid, id), m); }
          for (const e of p.evs || []) { const id = e._id || uid('e'); delete e._id; await this.store.set(P.ev(pid, id), e); }
        }
        this.roomId = rid; this.watchRoom(); return this.toast(`Campanha importada — código ${room.code}`);
      }
      this.toast('Arquivo não reconhecido');
    } catch (e) { this.toast(e.message || 'Falha ao importar'); }
  }
}
