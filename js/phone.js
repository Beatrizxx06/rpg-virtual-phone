// RPG Virtual Phone — o celular do jogador
import { $, esc, uid, live, md, corrupt, fakeNow, fakeTs, fmtTime, fmtDateLong, fmtDate, fmtDT, fmtRel, fmtDur, MES, Sound, speak, vibrate, icon, avatar, safeUrl, slug, fileKind } from './util.js';
import { P } from './backend.js';

const FILTERS = { none: 'Original', vhs: 'VHS', noir: 'Noir', night: 'Visão noturna', sepia: 'Antiga', grain: 'Granulado' };

export class Phone {
  constructor(host, store, phoneId, opts = {}) {
    this.host = host; this.store = store; this.id = phoneId;
    this.preview = !!opts.preview; this.mirror = !!opts.mirror; this.opts = opts;
    this.ph = null; this.msgs = []; this.evs = [];
    this.ui = { screen: 'boot', app: null, stack: [], unlocked: false, shade: false, recents: [], notifs: [], banners: [], call: null, prompt: null, sheet: null, typing: {}, noSignalUntil: 0, glitchUntil: 0, opened: {}, fails: 0, lockoutUntil: 0, pin: '', booting: true, loaded: false };
    this.seen = null; this.handled = new Set(); this.timers = new Map(); this.unsubs = [];
    this.lastStatus = '';
  }

  // ---------- ciclo de vida ----------
  mount() {
    this.host.innerHTML = `<div class="device-wrap"><div class="device" data-model="aurora">
      <button class="side pwr" data-a="power" aria-label="Botão liga/desliga"></button>
      <button class="side vup" data-a="vol" data-d="10" aria-label="Aumentar volume"></button>
      <button class="side vdn" data-a="vol" data-d="-10" aria-label="Diminuir volume"></button>
      <div class="screen">
        <div class="wall"></div>
        <div class="sb"></div>
        <div class="view"></div>
        <div class="navbar"></div>
        <div class="shade"></div>
        <div class="banners"></div>
        <div class="overlay"></div>
        <div class="dim"></div>
        <div class="fx"></div>
        <div class="island"></div>
        <div class="crack"></div>
      </div></div></div>`;
    this.root = $('.device', this.host);
    this.$ = (s) => $(s, this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('input', (e) => this.onInput(e));
    this.root.addEventListener('change', (e) => this.onChange(e));
    this.root.addEventListener('submit', (e) => { e.preventDefault(); this.submit(e.target); });
    this.root.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.root.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.render();
    this.unsubs.push(this.store.watchDoc(P.phone(this.id), (d) => this.onPhone(d), (e) => this.fail(e)));
    this.unsubs.push(this.store.watchCol(P.msgs(this.id), {}, (l) => this.onMsgs(l)));
    if (!this.preview) this.unsubs.push(this.store.watchCol(P.evs(this.id), {}, (l) => this.onEvents(l)));
    this.tick = setInterval(() => this.everySecond(), 1000);
    if (!this.preview) setTimeout(() => this.housekeeping(), 8000);
    setTimeout(() => { this.ui.booting = false; if (!this.preview && this.ph) Sound.play('boot'); this.render(); }, this.preview ? 300 : 2400);
    this.loadTimer = setTimeout(() => { if (!this.ui.loaded) { this.ui.loadErr = 'Sem conexão com o servidor. Verificando…'; this.render(); } }, 10000);
    return this;
  }
  async housekeeping() {
    try {
      const logs = await this.store.list(P.logs(this.id), { orderBy: 'at', dir: 'desc' });
      for (const l of logs.slice(300)) await this.store.del(P.log(this.id, l._id));
      const evs = await this.store.list(P.evs(this.id));
      for (const e of evs) if (e.done && (e.doneAt || e.at || 0) < Date.now() - 2 * 864e5) await this.store.del(P.ev(this.id, e._id));
    } catch {}
  }
  destroy() { this.unsubs.forEach((u) => u && u()); clearInterval(this.tick); for (const t of this.timers.values()) clearTimeout(t); Sound.stopAll(); this.stopAudio(); this.host.innerHTML = ''; }
  fail(e) { console.warn(e); this.ui.loadErr = 'Falha de conexão: ' + (e?.message || e?.code || ''); this.render(); }

  get dev() { return this.ph?.dev || {}; }
  now() { return fakeNow(this.dev); }
  ft(ts) { return fakeTs(this.dev, ts); }
  noService() { return this.dev.airplane || (this.dev.signal ?? 4) <= 0 || this.ui.noSignalUntil > Date.now(); }

  // ---------- dados ----------
  onPhone(d) {
    clearTimeout(this.loadTimer);
    const first = !this.ui.loaded;
    this.ui.loaded = true; this.ui.loadErr = '';
    const wasOff = this.dev.power === 'off';
    this.ph = d;
    if (d) {
      Sound.volume = (d.dev?.volume ?? 70) / 100;
      Sound.style = d.dev?.notifSound || 'classico';
      if (first && (d.dev?.lockType === 'swipe' && this.preview)) this.ui.unlocked = true;
      if (wasOff && d.dev?.power === 'on' && !first) { this.ui.booting = true; this.ui.unlocked = false; setTimeout(() => { this.ui.booting = false; this.render(); }, 2400); if (!this.preview) Sound.play('boot'); }
      if (this.mirror && d.status) this.applyMirror(d.status);
    }
    this.render();
    if (first) this.processMsgs();
  }
  applyMirror(s) {
    this.ui.unlocked = !!s.unlocked;
    if (s.screen === 'app' && s.app && this.ph?.apps?.[s.app]) { if (this.ui.app !== s.app) { this.ui.app = s.app; this.ui.stack = []; } this.ui.screen = 'app'; }
    else if (s.screen) { this.ui.screen = s.screen === 'app' ? 'home' : s.screen; }
  }
  onMsgs(list) { this.msgsLoaded = true; this.msgs = list.map((m) => ({ ...m, id: m._id })).sort((a, b) => (a.deliverAt || a.at) - (b.deliverAt || b.at)); this.processMsgs(); this.render(); }
  visibleMsgs() { const n = Date.now(); return this.msgs.filter((m) => !m.deliverAt || m.deliverAt <= n); }
  processMsgs() {
    if (!this.ph || !this.msgsLoaded) return;
    const vis = this.visibleMsgs();
    const n = Date.now();
    // agenda mensagens futuras
    for (const m of this.msgs) if (m.deliverAt && m.deliverAt > n && !this.timers.has('m' + m.id)) this.timers.set('m' + m.id, setTimeout(() => { this.timers.delete('m' + m.id); this.processMsgs(); this.render(); }, Math.min(m.deliverAt - n + 50, 2 ** 31 - 1)));
    if (!this.seen) {
      this.seen = new Set(vis.map((m) => m.id));
      // mensagens não lidas aparecem na tela de bloqueio ao ligar
      for (const m of vis.filter((x) => x.from === 'npc' && x.status !== 'read' && !x.deleted).slice(-4)) {
        const c = this.ph.convs?.[m.conv]; const app = this.appByType('messages');
        if (c) this.ui.notifs.unshift({ id: uid('n'), appId: app?.id || '', appName: app?.name || 'Mensagens', icon: app?.icon || 'chat', color: app?.color || '#2f7de1', title: this.convTitle(c), body: this.msgPreview(m), target: { conv: m.conv }, at: m.at });
      }
    }
    for (const m of vis) {
      if (this.seen.has(m.id)) continue;
      this.seen.add(m.id);
      if (m.from === 'npc') {
        const c = this.ph.convs?.[m.conv];
        const inside = this.ui.screen === 'app' && this.ui.app && this.ph.apps?.[this.ui.app]?.type === 'messages' && this.top()?.sub === 'conv' && this.top()?.p?.id === m.conv;
        if (!inside) this.notify({ appType: 'messages', title: this.convTitle(c), body: this.msgPreview(m), target: { conv: m.conv } });
      }
    }
    if (this.preview) return;
    for (const m of vis) if (m.from === 'npc' && m.status === 'sent') this.store.patch(P.msg(this.id, m.id), { status: 'delivered' }).catch(() => {});
    // mensagens que desaparecem
    for (const m of vis) if (m.vanish && m.readAt && !m.deleted) {
      const left = m.readAt + m.vanish * 1000 - n;
      const k = 'v' + m.id;
      if (left <= 0) this.store.patch(P.msg(this.id, m.id), { deleted: true, vanished: true }).catch(() => {});
      else if (!this.timers.has(k)) this.timers.set(k, setTimeout(() => { this.timers.delete(k); this.store.patch(P.msg(this.id, m.id), { deleted: true, vanished: true }).catch(() => {}); }, left));
    }
  }
  onEvents(list) {
    const n = Date.now();
    for (const e of list) {
      const id = e._id;
      if (e.done || this.handled.has(id)) continue;
      if (e.at && e.at > n + 500) { if (!this.timers.has('e' + id)) this.timers.set('e' + id, setTimeout(() => { this.timers.delete('e' + id); this.onEvents([e]); }, Math.min(e.at - n, 2 ** 31 - 1))); continue; }
      if (e.at && n - e.at > 6 * 3600e3 && e.type !== 'devpatch') { this.handled.add(id); this.store.patch(P.ev(this.id, id), { done: true, skipped: true }).catch(() => {}); continue; }
      this.handled.add(id);
      this.store.patch(P.ev(this.id, id), { done: true, doneAt: Date.now() }).catch(() => {});
      this.runEvent(e);
    }
  }
  runEvent(e) {
    const p = e.payload || {};
    switch (e.type) {
      case 'ring': Sound.loop('ringonly', 'ring', this.dev.ringtone, 2600); this.shake(p.secs || 6); setTimeout(() => Sound.stop('ringonly'), (p.secs || 6) * 1000); break;
      case 'vibrate': this.shake(p.secs || 3); break;
      case 'notify': this.notify({ appType: p.app || '', appName: p.appName, title: p.title, body: p.body, urgent: !!p.urgent, color: p.color }); break;
      case 'lock': this.ui.unlocked = false; this.ui.screen = 'lock'; this.ui.pin = ''; this.render(); this.sendStatus(); break;
      case 'unlock': this.ui.unlocked = true; if (this.ui.screen === 'lock') this.ui.screen = 'home'; this.render(); this.sendStatus(); break;
      case 'call': this.incoming(p); break;
      case 'nosignal': this.ui.noSignalUntil = Date.now() + (p.secs || 30) * 1000; this.render(); break;
      case 'reboot': this.ui.booting = true; this.ui.unlocked = false; this.ui.screen = 'lock'; this.ui.app = null; this.render(); Sound.play('boot'); setTimeout(() => { this.ui.booting = false; this.render(); }, 3200); break;
      case 'glitch': this.ui.glitchUntil = Date.now() + (p.secs || 4) * 1000; Sound.play('glitch'); this.shake(1); this.render(); setTimeout(() => this.render(), (p.secs || 4) * 1000 + 50); break;
      case 'typing': this.ui.typing[p.conv] = Date.now() + (p.secs || 5) * 1000; this.render(); setTimeout(() => this.render(), (p.secs || 5) * 1000 + 50); break;
      case 'devpatch': this.patch({ dev: p.dev || {} }); if (p.dev?.lockMsg) { this.ui.unlocked = false; this.ui.screen = 'lock'; } break;
      case 'lockmsg': this.patch({ dev: { lockMsg: p.text || '' } }); this.ui.unlocked = false; this.ui.screen = 'lock'; this.shake(1.5); Sound.play('glitch'); break;
    }
  }

  // ---------- escrita ----------
  patch(obj) { if (this.preview) return Promise.resolve(); return this.store.patch(P.phone(this.id), obj).catch((e) => console.warn(e)); }
  log(type, text, extra = {}) {
    if (this.preview) return;
    this.store.set(P.log(this.id, uid('l')), { type, text, at: Date.now(), ...extra }).catch(() => {});
  }
  sendStatus() {
    if (this.preview) return;
    const s = { screen: this.ui.screen, app: this.ui.app || '', unlocked: this.ui.unlocked };
    const k = JSON.stringify(s);
    if (k === this.lastStatus) return;
    this.lastStatus = k;
    clearTimeout(this.stT);
    this.stT = setTimeout(() => this.patch({ status: { ...s, seen: Date.now() } }), 400);
  }

  // ---------- notificações e efeitos ----------
  notify({ appType = '', appName = '', title = '', body = '', urgent = false, color = '', target = null }) {
    if (!this.ph) return;
    const app = live(this.ph.apps).find((a) => a.type === appType) || null;
    const n = { id: uid('n'), appId: app?.id || '', appName: appName || app?.name || 'Sistema', icon: app?.icon || (urgent ? 'bell' : 'info'), color: color || app?.color || (urgent ? '#d23b2f' : '#64748b'), title, body, urgent, target, at: Date.now() };
    this.ui.notifs.unshift(n); this.ui.notifs = this.ui.notifs.slice(0, 30);
    if (this.dev.notif === false && !urgent) { this.render(); return; }
    this.ui.banners = [n];
    if (!this.preview) { Sound.play(urgent ? 'urgent' : 'notif', this.dev.notifSound); vibrate(urgent ? [300, 100, 300, 100, 300] : [120]); }
    if (urgent) this.shake(1.2);
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { this.ui.banners = []; this.render(); }, urgent ? 9000 : 5000);
    this.render();
  }
  shake(secs = 2) {
    if (!this.root) return;
    this.root.classList.remove('shake'); void this.root.offsetWidth; this.root.classList.add('shake');
    if (!this.preview) vibrate(Array.from({ length: Math.ceil(secs * 2) }, (_, i) => (i % 2 ? 120 : 380)));
    clearTimeout(this.shakeT); this.shakeT = setTimeout(() => this.root.classList.remove('shake'), secs * 1000);
  }
  everySecond() {
    this.renderStatus();
    const lockT = this.$('.lk-time'); if (lockT) lockT.textContent = fmtTime(this.now());
    const homeT = this.$('.w-time'); if (homeT) homeT.textContent = fmtTime(this.now());
    const callT = this.$('.call-timer'); if (callT && this.ui.call?.start) callT.textContent = fmtDur((Date.now() - this.ui.call.start) / 1000);
    if (this.preview || !this.ph) return;
    // lembretes do calendário
    if (!this._remT || Date.now() - this._remT > 20000) {
      this._remT = Date.now();
      const fn = this.now();
      for (const e of live(this.ph.cal)) if (e.remind && !e.reminded && e.at <= fn && e.at > fn - 3600e3) { this.notify({ appType: 'calendar', title: 'Lembrete', body: e.title }); this.patch({ cal: { [e.id]: { reminded: true } } }); this.log('cal', `Lembrete disparado: ${e.title}`); }
    }
  }

  // ---------- navegação ----------
  top() { return this.ui.stack[this.ui.stack.length - 1] || null; }
  open(appId, sub = null, p = {}) {
    const a = this.ph?.apps?.[appId]; if (!a) return;
    this.ui.screen = 'app'; this.ui.app = appId; this.ui.stack = sub ? [{ sub, p }] : []; this.ui.shade = false;
    this.ui.recents = [appId, ...this.ui.recents.filter((x) => x !== appId)].slice(0, 8);
    this.log('app', `Abriu ${a.name}`, { app: appId });
    this.render(); this.sendStatus();
  }
  appByType(t) { return live(this.ph?.apps).find((a) => a.type === t); }
  push(sub, p = {}) { this.ui.stack.push({ sub, p }); this.ui.scrollBottom = sub === 'conv'; this.render(); }
  back() {
    if (this.ui.sheet) { this.ui.sheet = null; return this.render(); }
    if (this.ui.prompt) { this.ui.prompt = null; return this.render(); }
    if (this.ui.shade) { this.ui.shade = false; return this.render(); }
    if (this.ui.screen === 'recents') { this.ui.screen = this.ui.app ? 'app' : 'home'; return this.render(); }
    if (this.ui.screen === 'app') { this.stopAudio(); if (this.ui.stack.length) this.ui.stack.pop(); else this.home(); this.render(); this.sendStatus(); }
  }
  home() { this.stopAudio(); if (this.ui.screen === 'lock') return; this.ui.screen = 'home'; this.ui.stack = []; this.ui.shade = false; this.render(); this.sendStatus(); }

  // ---------- desbloqueio ----------
  tryUnlock(code) {
    const d = this.dev;
    if (Date.now() < this.ui.lockoutUntil) return;
    if (d.lockType === 'swipe' || !d.lockType || !d.lockCode) return this.unlockOk();
    if (code === undefined) { this.ui.lockPad = true; this.ui.pin = ''; this.ui.lockErr = ''; return this.render(); }
    if (String(code) === String(d.lockCode)) return this.unlockOk();
    this.ui.fails++;
    this.ui.lockErr = d.errorMsg || 'Senha incorreta';
    this.log('lock', `Tentativa de desbloqueio falhou (${d.lockType}: "${code}")`, { warn: true });
    if (this.ui.fails >= 5) { this.ui.lockoutUntil = Date.now() + 30000; this.ui.fails = 0; this.ui.lockErr = 'Muitas tentativas. Aguarde 30 segundos.'; setTimeout(() => { this.ui.lockErr = ''; this.render(); }, 30000); }
    Sound.play('error'); vibrate([80, 60, 80]);
    this.ui.pin = '';
    this.render();
    const pad = this.$('.lockpad'); pad?.classList.add('nope'); setTimeout(() => pad?.classList.remove('nope'), 500);
  }
  unlockOk() {
    this.ui.unlocked = true; this.ui.lockPad = false; this.ui.pin = ''; this.ui.lockErr = ''; this.ui.fails = 0;
    this.ui.screen = this.ui.app ? 'app' : 'home';
    Sound.play('unlock'); this.log('lock', 'Desbloqueou o celular');
    const n = this.ui.afterUnlock; this.ui.afterUnlock = null;
    if (n?.appId && this.ph.apps?.[n.appId]) { this.open(n.appId); if (n.target?.conv) this.push('conv', { id: n.target.conv }); }
    this.render(); this.sendStatus();
  }

  // ---------- chamadas ----------
  incoming(p) {
    if (this.dev.power === 'off') return;
    this.ui.call = { phase: 'ringing', dir: 'in', name: p.hidden ? 'Número oculto' : (p.name || 'Desconhecido'), number: p.hidden ? '' : (p.number || ''), avatar: p.avatar || '', hidden: !!p.hidden, lines: (p.lines || []).filter(Boolean), audio: p.audio || '', voice: p.voice !== false, idx: -1 };
    Sound.loop('ring', 'ring', p.ringtone || this.dev.ringtone, 2600);
    this.shake(30);
    clearTimeout(this.callT);
    this.callT = setTimeout(() => { if (this.ui.call?.phase === 'ringing') this.endCall('missed'); }, 30000);
    this.render();
  }
  answer() {
    const c = this.ui.call; if (!c) return;
    Sound.stop('ring'); this.root.classList.remove('shake'); clearTimeout(this.callT);
    c.phase = 'active'; c.start = Date.now(); c.idx = -1;
    this.log('call', `Atendeu ligação de ${c.name}`);
    if (c.audio && safeUrl(c.audio)) { this.playUrl(c.audio, () => this.callNextLine(true)); }
    this.callNextLine();
    this.render();
  }
  callNextLine(force) {
    const c = this.ui.call; if (!c || c.phase !== 'active') return;
    c.idx++;
    if (c.idx >= c.lines.length) { if (!c.audio || force) this.callT = setTimeout(() => this.endCall(c.dir === 'out' ? 'out' : 'in'), 2500); this.render(); return; }
    const line = c.lines[c.idx];
    this.render();
    if (c.voice && !c.audio) this.stopSpeak = speak(line.replace(/[()]/g, ''), { pitch: c.hidden ? 0.3 : 0.9, rate: 0.9, onend: () => { this.callT = setTimeout(() => this.callNextLine(), 700); } });
    else this.callT = setTimeout(() => this.callNextLine(), 2600 + line.length * 45);
  }
  dial(name, number, script = []) {
    if (this.ui.call) return;
    const svc = this.noService();
    this.ui.call = { phase: svc ? 'fail' : 'dialing', dir: 'out', name: name || number, number, lines: script, idx: -1, voice: true };
    this.log('call', `Ligou para ${name || number}${svc ? ' (sem serviço)' : ''}`, { warn: true });
    this.render();
    if (svc) { Sound.play('error'); this.callT = setTimeout(() => this.endCall('out', true), 2500); return; }
    Sound.loop('dial', 'dial', null, 3000);
    this.callT = setTimeout(() => {
      Sound.stop('dial');
      if (!this.ui.call) return;
      if (script.length) { this.ui.call.phase = 'active'; this.ui.call.start = Date.now(); this.callNextLine(); }
      else { this.ui.call.phase = 'noanswer'; Sound.play('hangup'); this.render(); this.callT = setTimeout(() => this.endCall('out', true), 2500); }
    }, script.length ? 4200 : 9000);
  }
  endCall(dir, silent) {
    const c = this.ui.call; if (!c) return;
    clearTimeout(this.callT); Sound.stop('ring'); Sound.stop('dial'); this.root?.classList.remove('shake');
    try { this.stopSpeak?.(); } catch {}
    this.stopAudio();
    const dur = c.start ? Math.round((Date.now() - c.start) / 1000) : 0;
    const d = c.phase === 'ringing' ? (dir === 'missed' ? 'missed' : 'declined') : (c.dir === 'out' ? 'out' : 'in');
    this.patch({ calls: { [uid('c')]: { name: c.name, number: c.number || (c.hidden ? 'Oculto' : ''), dir: d === 'declined' ? 'missed' : d, at: Date.now(), dur, hidden: !!c.hidden } } });
    if (d === 'missed') { this.log('call', `Chamada perdida de ${c.name}`); this.notify({ appType: 'phone', title: 'Chamada perdida', body: c.name }); }
    else if (d === 'declined') this.log('call', `Recusou ligação de ${c.name}`, { warn: true });
    else if (!silent) this.log('call', `Encerrou ligação com ${c.name} (${fmtDur(dur)})`);
    if (!silent && c.phase !== 'ringing') Sound.play('hangup');
    this.ui.call = null; this.render();
  }

  // ---------- áudio ----------
  playUrl(url, onend) {
    this.stopAudio();
    const a = new Audio(safeUrl(url)); a.volume = Sound.volume; this.audio = a;
    a.onended = () => { this.ui.playing = null; this.render(); onend?.(); };
    a.play().catch(() => { this.ui.playing = null; this.render(); });
  }
  playItem(key, url, transcript, dur) {
    if (this.ui.playing === key) { this.stopAudio(); return this.render(); }
    this.stopAudio(); this.ui.playing = key; this.ui.playDur = dur || 5;
    if (safeUrl(url)) this.playUrl(url);
    else this.stopSpeak = speak(transcript || '…', { pitch: 0.75, rate: 0.9, onend: () => { if (this.ui.playing === key) { this.ui.playing = null; this.render(); } } });
    this.render();
  }
  stopAudio() { try { this.audio?.pause(); } catch {} this.audio = null; try { this.stopSpeak?.(); } catch {} this.stopSpeak = null; this.ui.playing = null; }

  async record(onDone) {
    if (this.preview) return;
    if (this.rec) { this.rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = []; const r = new MediaRecorder(stream); this.rec = r; this.ui.recording = Date.now(); this.render();
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); this.rec = null;
        const dur = Math.round((Date.now() - this.ui.recording) / 1000); this.ui.recording = 0;
        const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
        this.ui.busy = 'Salvando gravação…'; this.render();
        try { const url = await this.store.upload(new File([blob], 'gravacao.webm', { type: blob.type })); await onDone(url, dur); } catch (e) { this.toast(e.message); }
        this.ui.busy = ''; this.render();
      };
      r.start();
    } catch { this.ui.recording = 0; this.toast('Microfone indisponível aqui. Use "Anexar arquivo de áudio".'); this.render(); }
  }
  toast(t) { this.ui.toast = t; this.render(); clearTimeout(this.toastT); this.toastT = setTimeout(() => { this.ui.toast = ''; this.render(); }, 3200); }

  // ---------- render ----------
  saveInputs() {
    const keep = {};
    this.root.querySelectorAll('[data-keep]').forEach((el) => { keep[el.dataset.keep] = { v: el.value, f: document.activeElement === el, s: el.selectionStart, e: el.selectionEnd }; });
    this.root.querySelectorAll('[data-scroll]').forEach((el) => { keep['§' + el.dataset.scroll] = el.scrollTop; });
    return keep;
  }
  restoreInputs(keep) {
    this.root.querySelectorAll('[data-keep]').forEach((el) => { const k = keep[el.dataset.keep]; if (k) { el.value = k.v; if (k.f) { el.focus({ preventScroll: true }); try { el.setSelectionRange(k.s, k.e); } catch {} } } });
    this.root.querySelectorAll('[data-scroll]').forEach((el) => { const k = keep['§' + el.dataset.scroll]; if (k != null) el.scrollTop = k; });
  }
  render() {
    if (!this.root) return;
    const keep = this.saveInputs();
    this.applyDevice();
    this.$('.view').innerHTML = this.viewHTML();
    this.$('.navbar').innerHTML = this.navHTML();
    this.$('.shade').innerHTML = this.ui.shade ? this.shadeHTML() : '';
    this.$('.shade').classList.toggle('open', !!this.ui.shade);
    this.$('.banners').innerHTML = this.ui.banners.map((n) => this.bannerHTML(n)).join('');
    this.$('.overlay').innerHTML = this.overlayHTML();
    this.restoreInputs(keep);
    this.renderStatus();
    if (this.ui.scrollBottom) { const c = this.$('.chat'); if (c) c.scrollTop = c.scrollHeight; this.ui.scrollBottom = false; }
    this.bindPattern();
  }
  applyDevice() {
    const d = this.dev, r = this.root;
    r.dataset.model = d.model || 'aurora';
    r.dataset.theme = d.dark === false ? 'light' : 'dark';
    r.dataset.icons = d.iconStyle || 'rounded';
    r.style.setProperty('--acc', d.accent || '#c8463c');
    r.style.setProperty('--font', `"${d.font || 'Manrope'}", system-ui, sans-serif`);
    this.$('.dim').style.opacity = String(Math.max(0, (100 - (d.brightness ?? 100)) / 100 * 0.75));
    const off = !this.ph || d.power === 'off';
    const wall = this.ui.screen === 'lock' || !this.ui.unlocked ? d.wallLock : d.wallHome;
    const w = safeUrl(wall);
    this.$('.wall').style.backgroundImage = w && !off ? `url("${w.replace(/"/g, '%22')}")` : 'none';
    r.classList.toggle('off', off && this.ui.loaded);
    r.classList.toggle('glitch', this.ui.glitchUntil > Date.now());
    r.classList.toggle('inapp', this.ui.screen === 'app' && this.ui.unlocked);
  }
  renderStatus() {
    const sb = this.$('.sb'); if (!sb) return;
    if (!this.ph || this.dev.power === 'off' || this.ui.booting) { sb.innerHTML = ''; return; }
    const d = this.dev, svc = !this.noService();
    const bars = svc ? Math.max(0, Math.min(4, d.signal ?? 4)) : 0;
    const bat = Math.max(0, Math.min(100, d.battery ?? 80));
    sb.innerHTML = `<button class="sb-in" data-a="shade" aria-label="Abrir painel de notificações">
      <span class="sb-time">${fmtTime(this.now())}</span>
      <span class="sb-r">
        ${d.airplane ? icon('plane', 'sm') : svc ? `<span class="bars">${[1, 2, 3, 4].map((i) => `<i class="${i <= bars ? 'on' : ''}" style="height:${i * 25}%"></i>`).join('')}</span>` : '<span class="nosvc">Sem serviço</span>'}
        ${d.wifi && !d.airplane ? icon('wifi', 'sm') : ''}${d.bt ? icon('bt', 'sm') : ''}
        <span class="bat ${bat <= 15 ? 'low' : ''}"><i style="width:${bat}%"></i></span><span class="batp">${bat}%</span>${d.charging ? icon('bolt', 'sm') : ''}
      </span></button>`;
  }
  navHTML() {
    if (!this.ph || this.dev.power === 'off' || this.ui.booting || !this.ui.unlocked || this.ui.call) return '';
    return `<button data-a="back" aria-label="Voltar">${icon('back')}</button><button data-a="home" class="pill" aria-label="Início"><span></span></button><button data-a="recents" aria-label="Recentes">${icon('square')}</button>`;
  }

  viewHTML() {
    if (!this.ui.loaded) return `<div class="boot"><div class="boot-logo">${icon('eye')}</div><div class="boot-sub">${esc(this.ui.loadErr || 'Conectando…')}</div></div>`;
    if (!this.ph) return `<div class="boot"><div class="boot-logo dim2">${icon('signal')}</div><div class="boot-t">Sem chip</div><div class="boot-sub">Este aparelho não está ativo. O mestre pode ter removido o celular.</div>${!this.preview && this.opts.onRejoin ? '<button class="rejoin" data-a="rejoin">Entrar em uma sala</button>' : ''}</div>`;
    if (this.ph.pending) return `<div class="boot"><div class="boot-logo spin">${icon('signal')}</div><div class="boot-t">Ativando aparelho</div><div class="boot-sub">Aguardando o mestre liberar o seu celular…</div><div class="boot-bar"><i></i></div></div>`;
    if (this.dev.power === 'off') return `<div class="offscreen"></div>`;
    if (this.ui.booting) return `<div class="boot"><div class="boot-logo spin">${icon('eye')}</div><div class="boot-t">${esc(this.dev.osName || 'Lumen OS')}</div><div class="boot-sub">${esc(this.dev.bootText || '')}</div><div class="boot-bar"><i></i></div></div>`;
    if (!this.ui.unlocked) return this.lockHTML();
    if (this.ui.screen === 'recents') return this.recentsHTML();
    if (this.ui.screen === 'app' && this.ui.app && this.ph.apps?.[this.ui.app]) return `<div class="app" data-type="${esc(this.ph.apps[this.ui.app].type)}">${this.appHTML(this.ui.app)}</div>${this.ui.toast ? `<div class="ptoast">${esc(this.ui.toast)}</div>` : ''}${this.ui.busy ? `<div class="ptoast">${esc(this.ui.busy)}</div>` : ''}`;
    return this.homeHTML() + (this.ui.toast ? `<div class="ptoast">${esc(this.ui.toast)}</div>` : '');
  }

  lockHTML() {
    const d = this.dev, n = this.now();
    const notifs = this.ui.notifs.slice(0, 4);
    if (this.ui.lockPad) {
      const t = d.lockType;
      let pad = '';
      if (t === 'pin') {
        const len = String(d.lockCode || '').length || 4;
        pad = `<div class="pin-dots">${Array.from({ length: len }, (_, i) => `<i class="${i < this.ui.pin.length ? 'on' : ''}"></i>`).join('')}</div>
          <div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => k ? `<button data-a="pin" data-k="${k}">${k}</button>` : '<span></span>').join('')}</div>`;
      } else if (t === 'password') {
        pad = `<form class="pw-form" data-a-submit="pw"><input type="password" data-keep="lockpw" class="pw-in" placeholder="Senha" autocomplete="off" aria-label="Senha"><button class="pw-ok" type="submit">${icon('fwd')}</button></form>`;
      } else if (t === 'pattern') {
        pad = `<div class="pattern"><svg class="pat-lines" viewBox="0 0 300 300"></svg>${Array.from({ length: 9 }, (_, i) => `<span class="pdot" data-i="${i + 1}"></span>`).join('')}</div>`;
      }
      return `<div class="lock pad lockpad"><div class="lk-ic">${icon('lock')}</div>
        <div class="lk-label">${t === 'pattern' ? 'Desenhe o padrão' : t === 'pin' ? 'Digite o PIN' : 'Digite a senha'}</div>
        ${d.lockHint ? `<div class="lk-hint">Dica: ${esc(d.lockHint)}</div>` : ''}
        <div class="lk-err">${esc(this.ui.lockErr || '')}</div>${pad}
        <button class="lk-cancel" data-a="lockcancel">Cancelar</button></div>`;
    }
    return `<div class="lock" data-swipe="unlock">
      <div class="lk-ic">${icon('lock')}</div>
      <div class="lk-date">${esc(fmtDateLong(n))}</div>
      <div class="lk-time">${fmtTime(n)}</div>
      ${d.lockMsg ? `<div class="lk-msg">${esc(corrupt(d.lockMsg, 1))}</div>` : ''}
      <div class="lk-notifs">${notifs.map((x) => `<div class="lk-n ${x.urgent ? 'urg' : ''}"><span class="ni" style="--c:${esc(x.color)}">${icon(x.icon)}</span><div><b>${esc(x.appName)} · ${esc(x.title)}</b><span>${esc(x.body)}</span></div></div>`).join('')}</div>
      <button class="lk-swipe" data-a="unlock"><span class="chev">${icon('back')}</span>${esc(d.lockType === 'swipe' || !d.lockCode ? 'Deslize para cima para abrir' : 'Deslize para desbloquear')}</button>
    </div>`;
  }

  homeHTML() {
    const n = this.now();
    const apps = live(this.ph.apps, 'order').filter((a) => !a.hidden);
    const dock = apps.slice(0, 4), rest = apps.slice(4);
    const unread = this.unreadCount();
    const tile = (a) => `<button class="appi" data-a="open" data-id="${esc(a.id)}"><span class="ico" style="--c:${esc(a.color || '#555')}">${icon(a.icon || 'square')}${a.type === 'messages' && unread ? `<b class="badge">${unread}</b>` : ''}${a.type === 'phone' && this.missedCount() ? `<b class="badge">${this.missedCount()}</b>` : ''}</span><span class="lbl">${esc(a.name)}</span></button>`;
    return `<div class="home ${this.dev.layout === 'compact' ? 'compact' : ''}">
      <div class="widget"><div class="w-time">${fmtTime(n)}</div><div class="w-date">${esc(fmtDateLong(n))}</div>${this.nextEvent() ? `<div class="w-ev">${icon('calendar', 'sm')} ${esc(this.nextEvent())}</div>` : ''}</div>
      <div class="grid">${rest.map(tile).join('')}</div>
      <div class="dock">${dock.map(tile).join('')}</div></div>`;
  }
  nextEvent() { const f = this.now(); const e = live(this.ph.cal).filter((x) => x.at > f).sort((a, b) => a.at - b.at)[0]; return e ? `${e.title} · ${fmtRel(e.at, f) === fmtTime(e.at) ? 'hoje ' + fmtTime(e.at) : fmtDate(e.at)}` : ''; }
  unreadCount() { return this.visibleMsgs().filter((m) => m.from === 'npc' && m.status !== 'read' && !m.deleted && this.ph.convs?.[m.conv]).length; }
  missedCount() { const seen = this.ui.callsSeen || 0; return live(this.ph.calls).filter((c) => c.dir === 'missed' && c.at > seen && c.at > Date.now() - 864e5).length; }

  recentsHTML() {
    const r = this.ui.recents.filter((id) => this.ph.apps?.[id] && !this.ph.apps[id].hidden);
    return `<div class="recents"><div class="rc-t">Recentes</div>
      ${r.length ? `<div class="rc-list">${r.map((id) => { const a = this.ph.apps[id]; return `<div class="rc-card"><button class="rc-x" data-a="rcx" data-id="${esc(id)}" aria-label="Fechar">${icon('x')}</button><button class="rc-body" data-a="open" data-id="${esc(id)}"><span class="ico" style="--c:${esc(a.color)}">${icon(a.icon)}</span><b>${esc(a.name)}</b></button></div>`; }).join('')}</div><button class="rc-clear" data-a="rcclear">Limpar tudo</button>` : '<div class="empty">Nenhum app recente</div>'}</div>`;
  }

  shadeHTML() {
    const d = this.dev, pm = d.perm || {};
    const q = (k, ic, label, on, allowed = true) => `<button class="qt ${on ? 'on' : ''} ${allowed ? '' : 'locked'}" data-a="qt" data-k="${k}" ${allowed ? '' : 'aria-disabled="true"'}>${icon(ic)}<span>${label}</span></button>`;
    return `<div class="sh-in">
      <div class="sh-head"><span>${esc(fmtDateLong(this.now()))}</span><span>${esc(d.carrier || '')}${this.noService() ? ' · Sem serviço' : ''}</span></div>
      <div class="qts">${q('wifi', 'wifi', 'Wi-Fi', d.wifi && !d.airplane, pm.wifi)}${q('bt', 'bt', 'Bluetooth', d.bt, pm.bt)}${q('airplane', 'plane', 'Avião', d.airplane, pm.airplane)}${q('dark', 'moon', 'Escuro', d.dark !== false, pm.dark)}${q('notif', 'bell', 'Alertas', d.notif !== false, pm.notif)}${q('investigation', 'search', 'Investigar', d.investigation, pm.investigation)}</div>
      <label class="sh-br">${icon('sun', 'sm')}<input type="range" min="15" max="100" value="${d.brightness ?? 100}" data-c="brightness" ${pm.brightness ? '' : 'disabled'} aria-label="Brilho"></label>
      <div class="sh-nt"><b>Notificações</b>${this.ui.notifs.length ? `<button data-a="clearn">Limpar</button>` : ''}</div>
      <div class="sh-list">${this.ui.notifs.length ? this.ui.notifs.map((n) => `<button class="sh-n ${n.urgent ? 'urg' : ''}" data-a="notifopen" data-id="${n.id}"><span class="ni" style="--c:${esc(n.color)}">${icon(n.icon)}</span><span class="tx"><b>${esc(n.appName)} · ${esc(n.title)}</b><span>${esc(n.body)}</span></span><span class="tm">${fmtTime(this.ft(n.at))}</span></button>`).join('') : '<div class="empty sm">Sem notificações</div>'}</div>
      <button class="sh-close" data-a="shade" aria-label="Fechar painel"><span></span></button></div>`;
  }
  bannerHTML(n) {
    return `<button class="banner ${n.urgent ? 'urg' : ''}" data-a="notifopen" data-id="${n.id}"><span class="ni" style="--c:${esc(n.color)}">${icon(n.icon)}</span><span class="tx"><b>${esc(n.appName)}${n.urgent ? ' · URGENTE' : ''}</b><strong>${esc(n.title)}</strong><span>${esc(n.body)}</span></span></button>`;
  }

  overlayHTML() {
    const c = this.ui.call;
    if (c) {
      const label = { ringing: c.hidden ? 'Chamada de número oculto' : 'Chamada recebida', dialing: 'Chamando…', active: '', noanswer: 'Ninguém atendeu', fail: 'Sem serviço — chamada não completada' }[c.phase] || '';
      const line = c.phase === 'active' && c.idx >= 0 && c.lines[c.idx] ? c.lines[c.idx] : '';
      return `<div class="callscr ${c.phase}">
        <div class="call-top"><div class="call-lbl">${esc(label)}</div>${avatar(c.avatar, c.hidden ? '?' : c.name, 'xl')}<div class="call-name">${esc(c.name)}</div><div class="call-num">${esc(c.number || '')}</div>${c.phase === 'active' ? `<div class="call-timer">${fmtDur((Date.now() - c.start) / 1000)}</div>` : ''}</div>
        <div class="call-sub">${line ? `<p>${esc(c.hidden ? corrupt(line, 1) : line)}</p>` : c.phase === 'active' ? '<p class="dots"><i></i><i></i><i></i></p>' : ''}</div>
        <div class="call-btns">${c.phase === 'ringing' ? `<button class="cb end" data-a="decline" aria-label="Recusar">${icon('phone')}</button><button class="cb ok" data-a="answer" aria-label="Atender">${icon('phone')}</button>` : `<button class="cb end" data-a="hangup" aria-label="Desligar">${icon('phone')}</button>`}</div></div>`;
    }
    if (this.ui.prompt) {
      const p = this.ui.prompt;
      return `<div class="sheet-bg" data-a="promptx"></div><form class="psheet" data-a-submit="prompt"><b>${esc(p.title)}</b>${p.hint ? `<span class="ph-hint">Dica: ${esc(p.hint)}</span>` : ''}<input type="${p.type || 'password'}" data-keep="prompt" class="pin-in" autocomplete="off" aria-label="${esc(p.title)}" autofocus>${p.err ? `<span class="ph-err">${esc(p.err)}</span>` : ''}<div class="ph-btns"><button type="button" data-a="promptx">Cancelar</button><button type="submit" class="pri">OK</button></div></form>`;
    }
    if (this.ui.sheet) {
      const s = this.ui.sheet;
      return `<div class="sheet-bg" data-a="sheetx"></div><div class="psheet"><b>${esc(s.title)}</b>${s.html || ''}${(s.items || []).map((it, i) => `<button class="sh-item" data-a="sheetpick" data-i="${i}">${it.icon ? icon(it.icon) : ''}${esc(it.label)}</button>`).join('')}<button class="sh-item muted" data-a="sheetx">Cancelar</button></div>`;
    }
    return '';
  }

  // ---------- apps ----------
  header(title, { back = true, right = '', sub = '' } = {}) {
    return `<header class="ah">${back ? `<button class="ah-b" data-a="back" aria-label="Voltar">${icon('back')}</button>` : '<span class="ah-sp"></span>'}<div class="ah-t"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div><div class="ah-r">${right}</div></header>`;
  }
  appHTML(appId) {
    const a = this.ph.apps[appId]; const t = this.top();
    switch (a.type) {
      case 'phone': return this.phoneApp(a, t);
      case 'messages': return this.msgApp(a, t);
      case 'gallery': return this.galleryApp(a, t);
      case 'files': return this.filesApp(a, t);
      case 'browser': return this.browserApp(a, t);
      case 'notes': return this.notesApp(a, t);
      case 'calendar': return this.calApp(a, t);
      case 'recorder': return this.recApp(a, t);
      case 'settings': return this.setApp(a, t);
      case 'clues': return this.cluesApp(a, t);
      default: return this.pageApp(a);
    }
  }

  // Telefone
  phoneApp(a, t) {
    const tab = this.ui.phTab || 'rec';
    let body = '';
    if (tab === 'rec') {
      const calls = live(this.ph.calls).sort((x, y) => y.at - x.at);
      body = calls.length ? calls.map((c) => `<button class="row" data-a="callback" data-id="${esc(c.id)}"><span class="cdir ${c.dir}">${icon(c.dir === 'out' ? 'out' : c.dir === 'missed' ? 'missed' : 'in')}</span><span class="tx"><b class="${c.dir === 'missed' ? 'red' : ''}">${esc(c.hidden ? 'Número oculto' : c.name || c.number)}</b><span>${esc(c.dir === 'missed' ? 'Perdida' : c.dir === 'out' ? 'Efetuada' : 'Recebida')}${c.dur ? ' · ' + fmtDur(c.dur) : ''}</span></span><span class="tm">${esc(fmtRel(this.ft(c.at), this.now()))}</span></button>`).join('') : '<div class="empty">Nenhuma chamada</div>';
    } else if (tab === 'ct') {
      const cs = live(this.ph.contacts).sort((x, y) => String(x.name).localeCompare(y.name));
      body = cs.length ? cs.map((c) => `<div class="row"><span>${avatar(c.avatar, c.unknown ? '?' : c.name)}</span><span class="tx"><b>${esc(c.name)}</b><span>${esc(c.number)}</span></span><button class="ib" data-a="callct" data-id="${esc(c.id)}" aria-label="Ligar">${icon('phone')}</button><button class="ib" data-a="msgct" data-id="${esc(c.id)}" aria-label="Mensagem">${icon('chat')}</button></div>`).join('') : '<div class="empty">Sem contatos</div>';
    } else {
      const num = this.ui.dialNum || '';
      body = `<div class="dialer"><div class="dial-num">${esc(num) || '&nbsp;'}</div><div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => `<button data-a="dk" data-k="${k}">${k}</button>`).join('')}</div><div class="dial-act"><span></span><button class="cb ok" data-a="dialgo" aria-label="Ligar">${icon('phone')}</button><button class="ib" data-a="dk" data-k="⌫" aria-label="Apagar">${icon('back')}</button></div></div>`;
    }
    if (tab === 'rec') this.ui.callsSeen = Date.now();
    return `${this.header(a.name, { back: false })}<div class="scroll" data-scroll="ph-${tab}">${body}</div>
      <nav class="tabs">${[['rec', 'clock', 'Recentes'], ['ct', 'users', 'Contatos'], ['kp', 'dial', 'Teclado']].map(([k, ic, l]) => `<button class="${tab === k ? 'on' : ''}" data-a="phtab" data-k="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>`;
  }

  // Mensagens
  convTitle(c) { if (!c) return 'Mensagem'; if (c.anon) return c.title || 'Desconhecido'; const ct = this.ph.contacts?.[c.contactId]; return c.title || ct?.name || 'Contato'; }
  msgPreview(m) { if (m.deleted) return 'Mensagem apagada'; if (m.kind === 'audio') return 'Mensagem de voz'; if (m.kind === 'image') return 'Foto'; return m.corrupt ? corrupt(m.text, m.corrupt) : m.text || ''; }
  msgApp(a, t) {
    if (t?.sub === 'conv') return this.convView(t.p.id);
    if (t?.sub === 'new') {
      const cs = live(this.ph.contacts).filter((c) => !c.unknown);
      return `${this.header('Nova conversa')}<div class="scroll">${cs.map((c) => `<button class="row" data-a="newconv" data-id="${esc(c.id)}">${avatar(c.avatar, c.name)}<span class="tx"><b>${esc(c.name)}</b><span>${esc(c.number)}</span></span></button>`).join('') || '<div class="empty">Sem contatos</div>'}</div>`;
    }
    const vis = this.visibleMsgs();
    const q = (this.ui.msgQ || '').toLowerCase();
    const convs = live(this.ph.convs).map((c) => { const ms = vis.filter((m) => m.conv === c.id); const last = ms[ms.length - 1]; return { ...c, last, unread: ms.filter((m) => m.from === 'npc' && m.status !== 'read' && !m.deleted).length, t: last ? last.at : 0 }; })
      .filter((c) => !q || this.convTitle(c).toLowerCase().includes(q) || vis.some((m) => m.conv === c.id && String(m.text || '').toLowerCase().includes(q)))
      .sort((x, y) => y.t - x.t);
    return `${this.header(a.name, { back: false, right: `<button class="ib" data-a="push" data-sub="new" aria-label="Nova conversa">${icon('edit')}</button>` })}
      <div class="search"><span>${icon('search', 'sm')}</span><input data-keep="msgq" data-c="msgQ" placeholder="Buscar" value="${esc(this.ui.msgQ || '')}" aria-label="Buscar conversas"></div>
      <div class="scroll" data-scroll="convs">${convs.map((c) => { const ct = this.ph.contacts?.[c.contactId]; return `<button class="row conv ${c.unread ? 'unread' : ''}" data-a="push" data-sub="conv" data-id="${esc(c.id)}">${avatar(c.avatar || ct?.avatar, c.anon ? '?' : this.convTitle(c))}<span class="tx"><b>${esc(this.convTitle(c))}</b><span>${c.last ? esc((c.last.from === 'me' ? 'Você: ' : '') + this.msgPreview(c.last)) : 'Sem mensagens'}</span></span><span class="tm">${c.last ? esc(fmtRel(this.ft(c.last.at), this.now())) : ''}${c.unread ? `<b class="badge s">${c.unread}</b>` : ''}</span></button>`; }).join('') || '<div class="empty">Nenhuma conversa</div>'}</div>`;
  }
  convView(id) {
    const c = this.ph.convs?.[id]; if (!c) return this.header('Conversa') + '<div class="empty">Conversa removida</div>';
    const ct = this.ph.contacts?.[c.contactId];
    const ms = this.visibleMsgs().filter((m) => m.conv === id);
    // marcar como lidas
    if (!this.preview) for (const m of ms) if (m.from === 'npc' && m.status !== 'read' && !m.deleted && !this._reading?.has(m.id)) { (this._reading ||= new Set()).add(m.id); this.store.patch(P.msg(this.id, m.id), { status: 'read', readAt: Date.now() }).then(() => { this._reading.delete(m.id); }).catch(() => this._reading.delete(m.id)); if (!m.readLogged) this.log('msg', `Leu mensagem de ${this.convTitle(c)}: "${this.msgPreview(m).slice(0, 60)}"`); }
    const typing = this.ui.typing[id] > Date.now();
    let lastDay = '';
    const bubbles = ms.map((m) => {
      const ts = this.ft(m.at); const day = fmtDate(ts);
      const sep = day !== lastDay ? `<div class="daysep">${esc(day === fmtDate(this.now()) ? 'Hoje' : day)}</div>` : ''; lastDay = day;
      const mine = m.from === 'me';
      let inner;
      if (m.deleted) inner = `<span class="del">${icon('msgx', 'sm')} ${m.vanished ? 'Esta mensagem desapareceu' : 'Esta mensagem foi apagada'}</span>`;
      else if (m.kind === 'audio') inner = this.audioBubble('m' + m.id, m.url, m.transcript, m.dur);
      else if (m.kind === 'image' && safeUrl(m.url)) inner = `<button class="mimg" data-a="viewimg" data-url="${esc(m.url)}"><img src="${esc(safeUrl(m.url))}" alt=""></button>${m.text ? `<span>${esc(m.text)}</span>` : ''}`;
      else inner = `<span class="${m.corrupt ? 'corr' : ''}">${esc(m.corrupt ? corrupt(m.text, m.corrupt) : m.text)}</span>`;
      const tick = mine ? `<span class="tick ${m.status}">${m.status === 'failed' ? '!' : m.status === 'read' ? '✓✓' : m.status === 'delivered' ? '✓✓' : '✓'}</span>` : '';
      return `${sep}<div class="bub ${mine ? 'me' : 'them'} ${m.deleted ? 'deleted' : ''} ${m.vanish && !m.deleted ? 'vanish' : ''}" data-a="bubmenu" data-id="${esc(m.id)}">${inner}<span class="bt">${m.vanish && !m.deleted ? icon('clock', 'xs') : ''}${fmtTime(ts)}${tick}</span>${m.status === 'failed' ? '<span class="retry">Não enviada · toque para tentar de novo</span>' : ''}</div>`;
    }).join('');
    const canReply = !c.noReply;
    return `${this.header(this.convTitle(c), { sub: c.anon ? 'Número oculto' : ct?.number || '', right: !c.anon && ct ? `<button class="ib" data-a="callct" data-id="${esc(c.contactId)}" aria-label="Ligar">${icon('phone')}</button>` : '' })}
      <div class="chat scroll" data-scroll="chat-${esc(id)}">${bubbles || '<div class="empty sm">Sem mensagens</div>'}${typing ? '<div class="bub them typing"><i></i><i></i><i></i></div>' : ''}</div>
      ${canReply ? `<form class="composer" data-a-submit="send" data-id="${esc(id)}"><button type="button" class="ib" data-a="attach" data-id="${esc(id)}" aria-label="Anexar">${icon('plus')}</button><input data-keep="msg-${esc(id)}" class="cin" placeholder="Mensagem" autocomplete="off" aria-label="Escrever mensagem"><button type="submit" class="ib send" aria-label="Enviar">${icon('send')}</button></form>` : '<div class="noreply">Não é possível responder a esta conversa</div>'}`;
  }
  audioBubble(key, url, transcript, dur) {
    const on = this.ui.playing === key;
    const bars = Array.from({ length: 22 }, (_, i) => `<i style="height:${20 + ((i * 37 + (dur || 3) * 11) % 70)}%"></i>`).join('');
    return `<span class="aud ${on ? 'on' : ''}" style="--d:${dur || 5}s"><button type="button" class="aplay" data-a="play" data-k="${esc(key)}" aria-label="${on ? 'Pausar' : 'Ouvir'}">${icon(on ? 'pause' : 'play')}</button><span class="wave">${bars}</span><span class="adur">${fmtDur(dur || 0)}</span></span>${on && transcript && !safeUrl(url) ? `<span class="transc">${esc(transcript)}</span>` : ''}`;
  }

  // Galeria
  galleryApp(a, t) {
    const inv = this.dev.investigation;
    const items = live(this.ph.gallery).filter((g) => !g.hidden || inv).sort((x, y) => y.at - x.at);
    if (t?.sub === 'photo') {
      const g = this.ph.gallery?.[t.p.id]; if (!g) return this.header('Foto') + '<div class="empty">Foto removida</div>';
      const showInfo = this.ui.photoInfo;
      return `<div class="photo-view">${this.header(fmtDT(g.at), { right: `<button class="ib" data-a="photoinfo" aria-label="Informações">${icon('info')}</button><button class="ib" data-a="markclue" data-src="Galeria" data-t="${esc(g.caption || 'Foto ' + fmtDate(g.at))}" data-x="${esc(g.caption || '')}" aria-label="Marcar como pista">${icon('star')}</button>` })}
        <div class="pv-img f-${esc(g.filter || 'none')}"><img src="${esc(safeUrl(g.url))}" alt="${esc(g.caption || '')}">${g.filter === 'vhs' ? `<span class="rec-ts">● REC ${esc(fmtDT(g.at))}</span>` : ''}${inv && g.hiddenNote ? `<span class="uv">${esc(g.hiddenNote)}</span>` : ''}</div>
        ${g.caption ? `<div class="pv-cap">${esc(g.caption)}</div>` : ''}
        ${showInfo ? `<div class="pv-meta"><b>Detalhes</b>${[['Data', fmtDT(g.at)], ['Álbum', g.album], ['Câmera', g.meta?.camera], ['Local', g.meta?.local], ['Coordenadas', g.meta?.coords], ['Obs.', g.meta?.obs], ...(inv && g.hiddenNote ? [['Análise', g.hiddenNote]] : [])].filter((r) => r[1]).map((r) => `<div><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div>` : ''}</div>`;
    }
    const albums = ['Todas', ...new Set(items.map((g) => g.album).filter(Boolean))];
    const al = albums.includes(this.ui.album) ? this.ui.album : 'Todas';
    const shown = items.filter((g) => al === 'Todas' || g.album === al);
    let lastDay = '';
    const grid = shown.map((g) => { const d = fmtDate(g.at); const h = d !== lastDay ? `<div class="gday">${esc(d)}</div>` : ''; lastDay = d; return `${h}<button class="gthumb f-${esc(g.filter || 'none')}" data-a="push" data-sub="photo" data-id="${esc(g.id)}"><img src="${esc(safeUrl(g.url))}" alt="${esc(g.caption || '')}" loading="lazy"></button>`; }).join('');
    return `${this.header(a.name, { back: false })}<div class="chips">${albums.map((x) => `<button class="${x === al ? 'on' : ''}" data-a="album" data-k="${esc(x)}">${esc(x)}</button>`).join('')}</div><div class="scroll" data-scroll="gal"><div class="ggrid">${grid || '<div class="empty">Nenhuma foto</div>'}</div></div>`;
  }

  // Arquivos
  isOpen(kind, id) { return !!this.ui.opened[kind + id]; }
  filesApp(a, t) {
    const inv = this.dev.investigation;
    const files = live(this.ph.files).filter((f) => !f.hidden || inv);
    if (t?.sub === 'file') return this.fileView(t.p.id);
    const folder = t?.sub === 'folder' ? t.p.id : '';
    const fo = folder ? this.ph.folders?.[folder] : null;
    const folders = folder ? [] : live(this.ph.folders, 'order').filter((f) => !f.hidden || inv);
    const list = files.filter((f) => (f.folder || '') === folder && (folder || !this.ph.folders?.[f.folder])).sort((x, y) => y.at - x.at);
    const kIcon = { text: 'doc', image: 'image', audio: 'music', video: 'film', pdf: 'doc', other: 'doc' };
    return `${this.header(fo ? fo.name : a.name, { back: !!folder })}<div class="scroll" data-scroll="files-${esc(folder)}">
      ${folders.map((f) => `<button class="row" data-a="openfolder" data-id="${esc(f.id)}"><span class="fic fold">${icon('folder')}</span><span class="tx"><b>${esc(f.name)}</b><span>${live(this.ph.files).filter((x) => x.folder === f.id && (!x.hidden || inv)).length} itens</span></span>${f.locked && !this.isOpen('fo', f.id) ? icon('lock', 'sm') : ''}</button>`).join('')}
      ${list.map((f) => `<button class="row" data-a="openfile" data-id="${esc(f.id)}"><span class="fic k-${esc(f.kind)}">${icon(kIcon[f.kind] || 'doc')}</span><span class="tx"><b>${esc(f.name)}</b><span>${esc(fmtDate(f.at))}${f.secret ? ' · <em class="conf">CONFIDENCIAL</em>' : ''}</span></span>${f.locked && !this.isOpen('fi', f.id) ? icon('lock', 'sm') : ''}</button>`).join('')}
      ${!folders.length && !list.length ? '<div class="empty">Pasta vazia</div>' : ''}</div>`;
  }
  fileView(id) {
    const f = this.ph.files?.[id]; if (!f) return this.header('Arquivo') + '<div class="empty">Arquivo removido</div>';
    const url = safeUrl(f.url); let body = '';
    const inv = this.dev.investigation;
    if (f.kind === 'text') body = `<div class="paper ${f.secret ? 'secret' : ''}">${f.secret ? '<span class="stamp">CONFIDENCIAL</span>' : ''}${md(f.text, { reveal: inv })}</div>`;
    else if (f.kind === 'image') body = `<div class="fimg"><img src="${esc(url)}" alt=""></div>`;
    else if (f.kind === 'audio') body = `<div class="faud">${this.audioBubble('f' + id, f.url, f.transcript || f.text, f.dur || 0)}</div>`;
    else if (f.kind === 'video') body = url ? `<video class="fvid" src="${esc(url)}" controls playsinline></video>` : '<div class="empty">Vídeo indisponível</div>';
    else if (f.kind === 'pdf') body = url ? `<iframe class="fpdf" src="${esc(url)}" title="${esc(f.name)}"></iframe><a class="flink" href="${esc(url)}" target="_blank" rel="noopener">Abrir PDF em nova aba</a>` : '<div class="empty">PDF indisponível</div>';
    else body = url ? `<div class="empty">Formato sem visualização.<br><a class="flink" href="${esc(url)}" target="_blank" rel="noopener">Abrir arquivo</a></div>` : '<div class="empty">Arquivo corrompido</div>';
    return `${this.header(f.name, { right: `<button class="ib" data-a="markclue" data-src="Arquivos" data-t="${esc(f.name)}" data-x="${esc(String(f.text || '').slice(0, 140))}" aria-label="Marcar como pista">${icon('star')}</button>` })}<div class="scroll fview" data-scroll="file-${esc(id)}">${body}</div>`;
  }

  // Internet
  browserApp(a, t) {
    const b = this.ui.br || (this.ui.br = { mode: 'home', url: '', q: '', hist: [] });
    const eng = this.dev.engine || 'Vigia';
    const bar = `<form class="urlbar" data-a-submit="go"><span>${icon(b.mode === 'page' ? 'lock' : 'search', 'sm')}</span><input data-keep="url" class="url-in" placeholder="Pesquisar ou digitar endereço" value="${esc(b.mode === 'page' ? b.url : b.mode === 'search' ? b.q : '')}" autocomplete="off" aria-label="Endereço"></form>`;
    let body = '';
    if (b.mode === 'home') {
      body = `<div class="engine"><div class="eng-logo">${esc(eng)}</div><form class="eng-form" data-a-submit="go"><input data-keep="engq" class="url-in" placeholder="Pesquisar no ${esc(eng)}" autocomplete="off" aria-label="Pesquisar"><button class="ib" type="submit" aria-label="Pesquisar">${icon('search')}</button></form>
        <button class="hist-btn" data-a="brhist">${icon('clock', 'sm')} Histórico</button></div>`;
    } else if (b.mode === 'history') {
      const h = live(this.ph.web?.history).sort((x, y) => y.at - x.at);
      body = `<div class="brpad"><h3>Histórico</h3>${h.map((x) => `<button class="row" data-a="nav" data-url="${esc(x.url)}"><span class="tx"><b>${esc(x.title || x.url)}</b><span>${esc(x.url)} · ${esc(fmtDT(this.ft(x.at)))}</span></span></button>`).join('') || '<div class="empty sm">Vazio</div>'}</div>`;
    } else if (b.mode === 'search') {
      const res = this.search(b.q);
      body = `<div class="brpad"><div class="eng-mini">${esc(eng)}</div><div class="res-n">Cerca de ${res.length} resultado${res.length === 1 ? '' : 's'}</div>${res.map((p) => `<button class="sres" data-a="nav" data-url="${esc(p.url)}"><span class="s-url">${esc(p.url)}</span><b>${esc(p.title)}</b><span>${esc(p.snippet || String(p.body || '').replace(/[#*|>\[\]()]/g, '').slice(0, 140))}…</span></button>`).join('') || `<div class="empty sm">Nenhum resultado para “${esc(b.q)}”.</div>`}</div>`;
    } else {
      const p = this.findPage(b.url);
      if (!p) body = `<div class="err404"><b>404</b><p>${esc(this.dev.web404 || 'Página não encontrada')}</p><span>${esc(b.url)}</span></div>`;
      else if (p.kind === 'news') body = `<article class="news"><div class="outlet">${esc(p.outlet || 'Notícias')}</div><h1>${esc(p.title)}</h1><div class="ndate">${esc(fmtDT(p.date || p.at || Date.now()))}</div>${p.image && safeUrl(p.image) ? `<img class="nimg" src="${esc(safeUrl(p.image))}" alt="">` : ''}<div class="nbody md">${md(p.body, { reveal: this.dev.investigation })}</div></article>`;
      else body = `<article class="site" style="--sc:${esc(p.color || '#1f2937')}"><div class="site-h">${esc(p.title)}</div><div class="site-b md">${md(p.body, { reveal: this.dev.investigation })}</div></article>`;
    }
    return `<div class="browser">${this.header(a.name, { back: false, right: `<button class="ib" data-a="brhome" aria-label="Início do navegador">${icon('grid')}</button>` })}${bar}<div class="scroll" data-scroll="br-${esc(b.mode + b.url + b.q)}">${body}</div></div>`;
  }
  norm(u) { return String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '').trim(); }
  findPage(url) { const n = this.norm(url); return live(this.ph.web?.pages).find((p) => this.norm(p.url) === n && !p.hidden); }
  search(q) {
    const words = this.norm(q).normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter((w) => w.length > 1);
    if (!words.length) return [];
    return live(this.ph.web?.pages).filter((p) => !p.hidden && !p.noindex).map((p) => {
      const hay = `${p.title} ${p.keywords} ${p.body} ${p.url}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const kw = String(p.keywords || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const s = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0) + (kw.includes(w) ? 2 : 0), 0) + (p.priority || 0);
      return { ...p, s };
    }).filter((p) => p.s > 0).sort((a, b) => b.s - a.s);
  }
  navigate(url, fromSearch) {
    const b = this.ui.br; url = String(url || '').trim(); if (!url) return;
    const looksUrl = /\.[a-z]{2,}/i.test(url) && !/\s/.test(url);
    if (!looksUrl && !fromSearch) { b.mode = 'search'; b.q = url; this.log('web', `Pesquisou: "${url}"`); return this.render(); }
    b.mode = 'page'; b.url = this.norm(url);
    const p = this.findPage(url);
    this.patch({ web: { history: { [uid('h')]: { url: b.url, title: p?.title || '404', at: Date.now() } } } });
    this.log('web', `Visitou ${b.url}${p ? '' : ' (não encontrada)'}`);
    this.render();
  }

  // Notas
  notesApp(a, t) {
    if (t?.sub === 'note') {
      const n = this.ph.notes?.[t.p.id]; if (!n) return this.header('Nota') + '<div class="empty">Nota removida</div>';
      const mine = n.by !== 'gm';
      return `${this.header(mine ? 'Editar nota' : 'Nota', { right: mine ? `<button class="ib" data-a="delnote" data-id="${esc(t.p.id)}" aria-label="Excluir nota">${icon('trash')}</button>` : `<button class="ib" data-a="markclue" data-src="Notas" data-t="${esc(n.title)}" data-x="${esc(String(n.body).slice(0, 140))}" aria-label="Marcar como pista">${icon('star')}</button>` })}
        ${mine ? `<div class="note-ed"><input class="note-t" data-keep="nt-${esc(t.p.id)}" data-note="${esc(t.p.id)}" data-f="title" value="${esc(n.title)}" placeholder="Título" aria-label="Título"><textarea class="note-b" data-keep="nb-${esc(t.p.id)}" data-note="${esc(t.p.id)}" data-f="body" placeholder="Escreva suas observações… (use [ ] para lista)" aria-label="Texto">${esc(n.body)}</textarea></div>`
        : `<div class="scroll"><div class="note-view"><h2>${esc(n.title)}</h2><div class="nmeta">${esc(fmtDT(this.ft(n.at)))} · recebida</div><div class="md">${this.checkMd(n.body, t.p.id)}</div></div></div>`}`;
    }
    const ns = live(this.ph.notes).sort((x, y) => (y.pinned ? 1 : 0) - (x.pinned ? 1 : 0) || y.at - x.at);
    return `${this.header(a.name, { back: false, right: `<button class="ib" data-a="newnote" aria-label="Nova nota">${icon('plus')}</button>` })}<div class="scroll notes-grid" data-scroll="notes">${ns.map((n) => `<button class="ncard ${n.by === 'gm' ? 'gm' : ''}" data-a="push" data-sub="note" data-id="${esc(n.id)}"><b>${n.pinned ? icon('pin', 'xs') : ''}${esc(n.title || 'Sem título')}</b><span>${esc(String(n.body || '').slice(0, 120))}</span><em>${esc(fmtRel(this.ft(n.at), this.now()))}</em></button>`).join('') || '<div class="empty">Sem notas</div>'}</div>`;
  }
  checkMd(body, id) {
    let i = -1;
    return md(body).replace(/<li class="md-chk/g, () => { i++; return `<li data-a="chk" data-id="${esc(id)}" data-i="${i}" class="md-chk`; });
  }

  // Calendário
  calApp(a, t) {
    const f = this.now(); const base = new Date(f);
    const off = this.ui.calOff || 0;
    const m = new Date(base.getFullYear(), base.getMonth() + off, 1);
    const evs = live(this.ph.cal);
    const sel = this.ui.calDay || new Date(f).toDateString();
    const first = m.getDay(), days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push('<span></span>');
    for (let d = 1; d <= days; d++) {
      const dt = new Date(m.getFullYear(), m.getMonth(), d); const ds = dt.toDateString();
      const de = evs.filter((e) => new Date(e.at).toDateString() === ds);
      cells.push(`<button class="cd ${ds === new Date(f).toDateString() ? 'today' : ''} ${ds === sel ? 'sel' : ''}" data-a="calday" data-k="${esc(ds)}">${d}${de.length ? `<i class="${de.some((e) => e.mystery) ? 'mys' : ''}"></i>` : ''}</button>`);
    }
    const dayEvs = evs.filter((e) => new Date(e.at).toDateString() === sel).sort((x, y) => x.at - y.at);
    return `${this.header(a.name, { back: false, right: `<button class="ib" data-a="newev" aria-label="Novo evento">${icon('plus')}</button>` })}
      <div class="scroll" data-scroll="cal"><div class="cal-h"><button class="ib" data-a="calm" data-d="-1" aria-label="Mês anterior">${icon('back')}</button><b>${esc(MES[m.getMonth()])} ${m.getFullYear()}</b><button class="ib" data-a="calm" data-d="1" aria-label="Próximo mês">${icon('fwd')}</button></div>
      <div class="cal-g">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<span class="cw">${x}</span>`).join('')}${cells.join('')}</div>
      <div class="cal-list">${dayEvs.map((e) => `<div class="cev ${e.mystery ? 'mys' : ''}"><span class="cev-t">${fmtTime(e.at)}</span><div><b>${esc(e.mystery ? corrupt(e.title, 1) : e.title)}</b>${e.note ? `<span>${esc(e.note)}</span>` : ''}</div>${e.remind ? icon('bell', 'xs') : ''}</div>`).join('') || '<div class="empty sm">Nada neste dia</div>'}</div></div>`;
  }

  // Gravador
  recApp(a) {
    const rs = live(this.ph.recs).filter((r) => !r.hidden).sort((x, y) => y.at - x.at);
    const rec = !!this.ui.recording;
    return `${this.header(a.name, { back: false })}<div class="scroll" data-scroll="recs">${rs.map((r) => `<div class="recrow"><div class="rr-t"><b>${esc(r.title)}</b><span>${esc(fmtDT(this.ft(r.at)))}${r.by === 'player' ? ' · sua gravação' : r.found ? ' · encontrada' : ''}</span></div>${this.audioBubble('r' + r.id, r.url, r.transcript, r.dur)}</div>`).join('') || '<div class="empty">Nenhuma gravação</div>'}</div>
      <div class="rec-ctl"><button class="recbtn ${rec ? 'on' : ''}" data-a="record" aria-label="${rec ? 'Parar' : 'Gravar'}">${icon(rec ? 'square' : 'rec')}</button><label class="attach-a">${icon('upload', 'sm')} Anexar arquivo de áudio<input type="file" accept="audio/*" data-file="recfile" hidden></label></div>`;
  }

  // Configurações
  setApp(a, t) {
    const d = this.dev, pm = d.perm || {};
    const tg = (k, label, ic, on) => `<label class="srow ${pm[k] ? '' : 'locked'}">${icon(ic)}<span class="tx"><b>${label}</b>${pm[k] ? '' : '<span>Gerenciado pela organização</span>'}</span><input type="checkbox" class="sw" data-tg="${k}" ${on ? 'checked' : ''} ${pm[k] ? '' : 'disabled'}></label>`;
    const sl = (k, label, ic, v) => `<label class="srow col ${pm[k] ? '' : 'locked'}"><span class="sr-h">${icon(ic)}<b>${label}</b><span>${v}%</span></span><input type="range" min="${k === 'brightness' ? 15 : 0}" max="100" value="${v}" data-c="${k}" ${pm[k] ? '' : 'disabled'} aria-label="${label}"></label>`;
    return `${this.header(a.name, { back: false })}<div class="scroll set" data-scroll="set">
      <div class="sgrp"><div class="prof">${avatar(d.avatar, d.ownerName || 'Eu', 'lg')}<div><b>${esc(d.ownerName || '')}</b><span>${esc(this.ph.number || '')}</span></div></div></div>
      <div class="sgrp">${tg('wifi', 'Wi-Fi', 'wifi', d.wifi)}${tg('bt', 'Bluetooth', 'bt', d.bt)}${tg('airplane', 'Modo avião', 'plane', d.airplane)}</div>
      <div class="sgrp">${tg('dark', 'Modo escuro', 'moon', d.dark !== false)}${sl('brightness', 'Brilho', 'sun', d.brightness ?? 100)}${sl('volume', 'Volume', 'vol', d.volume ?? 70)}</div>
      <div class="sgrp">${tg('notif', 'Notificações', 'bell', d.notif !== false)}<label class="srow ${pm.ringtone ? '' : 'locked'}">${icon('music')}<span class="tx"><b>Toque</b></span><select data-c="ringtone" ${pm.ringtone ? '' : 'disabled'} aria-label="Toque">${['classico', 'digital', 'sussurro', 'estatica'].map((r) => `<option value="${r}" ${d.ringtone === r ? 'selected' : ''}>${{ classico: 'Clássico', digital: 'Digital', sussurro: 'Sussurro', estatica: 'Estática' }[r]}</option>`).join('')}</select></label>
        ${tg('investigation', 'Modo investigação', 'search', d.investigation)}</div>
      <div class="sgrp"><button class="srow ${pm.password ? '' : 'locked'}" data-a="chgpw">${icon('lock')}<span class="tx"><b>Senha de bloqueio</b><span>${pm.password ? ({ swipe: 'Nenhuma', pin: 'PIN', password: 'Senha', pattern: 'Padrão' }[d.lockType] || 'Nenhuma') : 'Gerenciado pela organização'}</span></span></button></div>
      <div class="sgrp about"><div><span>Aparelho</span><b>${esc(d.name || '')}</b></div><div><span>Sistema</span><b>${esc(d.osName || 'Lumen OS')}</b></div><div><span>Número</span><b>${esc(this.ph.number || '')}</b></div><div><span>Operadora</span><b>${esc(d.carrier || '')}</b></div><div><span>Bateria</span><b>${d.battery ?? 0}%</b></div></div></div>`;
  }

  // Pistas
  cluesApp(a) {
    const cs = live(this.ph.clues).sort((x, y) => y.at - x.at);
    return `${this.header(a.name, { back: false, right: `<button class="ib" data-a="newclue" aria-label="Nova pista">${icon('plus')}</button>` })}
      <div class="inv-bar ${this.dev.investigation ? 'on' : ''}">${icon('search', 'sm')} Modo investigação ${this.dev.investigation ? 'ativo — detalhes ocultos visíveis' : 'desligado'}</div>
      <div class="scroll" data-scroll="clues">${cs.map((c) => `<div class="clue ${c.by === 'gm' ? 'gm' : ''}"><div class="cl-h"><b>${esc(c.title)}</b><span>${esc(c.source || '')}</span></div>${c.text ? `<p>${esc(c.text)}</p>` : ''}${c.note ? `<p class="cl-note">${esc(c.note)}</p>` : ''}<div class="cl-f"><span>${esc(fmtDT(this.ft(c.at)))}</span>${c.by !== 'gm' ? `<button data-a="delclue" data-id="${esc(c.id)}">Remover</button>` : ''}</div></div>`).join('') || '<div class="empty">Nenhuma pista ainda. Toque na estrela em fotos, arquivos e notas para marcar uma pista.</div>'}</div>`;
  }
  addClue(title, text, source) {
    const id = uid('k');
    this.patch({ clues: { [id]: { title: title || 'Pista', text: text || '', source: source || '', by: 'player', at: Date.now() } } });
    this.log('clue', `Marcou pista: ${title}`, { warn: true });
    this.toast('Pista registrada');
  }

  pageApp(a) {
    return `${this.header(a.name, { back: false })}<div class="scroll custom-page" style="--pc:${esc(a.color || '#333')}" data-scroll="pg-${esc(a.id)}"><div class="md">${md(a.content || '', { reveal: this.dev.investigation })}</div></div>`;
  }

  // ---------- eventos de interface ----------
  onClick(e) {
    if (!this.preview) Sound.unlock();
    const clue = e.target.closest('.clue-hidden');
    if (clue && !clue.classList.contains('shown')) { clue.textContent = clue.dataset.clue; clue.classList.add('shown'); if (!this.preview) { this.addClue('Detalhe revelado', clue.dataset.clue, this.ph.apps?.[this.ui.app]?.name || ''); } return; }
    const link = e.target.closest('.md-link');
    if (link) { const br = this.appByType('browser'); if (br) { if (this.ui.app !== br.id) this.open(br.id); this.ui.br ||= { mode: 'home' }; this.navigate(link.dataset.href, true); } return; }
    const el = e.target.closest('[data-a]'); if (!el || !this.root.contains(el)) return;
    const a = el.dataset.a, id = el.dataset.id;
    if (el.tagName === 'FORM') return;
    switch (a) {
      case 'power': return this.pressPower();
      case 'rejoin': return this.opts.onRejoin?.();
      case 'vol': { if (this.dev.perm?.volume === false) return; const v = Math.max(0, Math.min(100, (this.dev.volume ?? 70) + Number(el.dataset.d))); this.patch({ dev: { volume: v } }); Sound.volume = v / 100; Sound.play('tap'); this.toast(`Volume ${v}%`); return; }
      case 'shade': this.ui.shade = !this.ui.shade; return this.render();
      case 'back': return this.back();
      case 'home': return this.home();
      case 'recents': this.ui.screen = this.ui.screen === 'recents' ? (this.ui.app ? 'app' : 'home') : 'recents'; return this.render();
      case 'rcx': this.ui.recents = this.ui.recents.filter((x) => x !== id); if (this.ui.app === id) this.ui.app = null; return this.render();
      case 'rcclear': this.ui.recents = []; this.ui.app = null; this.ui.screen = 'home'; return this.render();
      case 'open': return this.open(id);
      case 'unlock': return this.tryUnlock();
      case 'lockcancel': this.ui.lockPad = false; this.ui.pin = ''; return this.render();
      case 'pin': {
        if (Date.now() < this.ui.lockoutUntil) return;
        const k = el.dataset.k; Sound.play('tap');
        if (k === '⌫') this.ui.pin = this.ui.pin.slice(0, -1); else this.ui.pin += k;
        const len = String(this.dev.lockCode || '').length || 4;
        if (this.ui.pin.length >= len) { const c = this.ui.pin; return this.tryUnlock(c); }
        return this.render();
      }
      case 'qt': {
        const k = el.dataset.k; if (!this.dev.perm?.[k]) { this.toast('Gerenciado pela organização'); return; }
        const cur = k === 'dark' ? this.dev.dark !== false : k === 'notif' ? this.dev.notif !== false : !!this.dev[k];
        this.patch({ dev: { [k]: !cur } }); this.log('set', `${!cur ? 'Ativou' : 'Desativou'} ${k}`); return;
      }
      case 'clearn': this.ui.notifs = []; return this.render();
      case 'notifopen': {
        const n = this.ui.notifs.find((x) => x.id === id); this.ui.banners = []; this.ui.shade = false;
        if (!n) return this.render();
        if (!this.ui.unlocked) { this.ui.afterUnlock = n; return this.tryUnlock(); }
        if (n.appId) { this.open(n.appId); if (n.target?.conv) this.push('conv', { id: n.target.conv }); }
        return this.render();
      }
      case 'answer': return this.answer();
      case 'decline': return this.endCall('declined');
      case 'hangup': return this.endCall(this.ui.call?.dir);
      case 'phtab': this.ui.phTab = el.dataset.k; return this.render();
      case 'dk': { const k = el.dataset.k; this.ui.dialNum = k === '⌫' ? (this.ui.dialNum || '').slice(0, -1) : (this.ui.dialNum || '') + k; Sound.play('tap'); return this.render(); }
      case 'dialgo': { const num = this.ui.dialNum || ''; if (!num) return; const ct = live(this.ph.contacts).find((c) => String(c.number).replace(/\D/g, '') === num.replace(/\D/g, '') && num.replace(/\D/g, '')); return this.dial(ct?.name || num, num, ct?.callScript || []); }
      case 'callct': { const c = this.ph.contacts?.[id]; if (c) this.dial(c.name, c.number, c.callScript || []); return; }
      case 'callback': { const c = this.ph.calls?.[id]; if (!c) return; if (c.hidden) { this.toast('Não é possível ligar para número oculto'); return; } const ct = live(this.ph.contacts).find((x) => x.number === c.number || x.name === c.name); return this.dial(c.name, c.number, ct?.callScript || []); }
      case 'msgct': { const conv = this.ensureConv(id); const m = this.appByType('messages'); if (m) { this.open(m.id); this.push('conv', { id: conv }); } return; }
      case 'newconv': { const conv = this.ensureConv(id); this.ui.stack = [{ sub: 'conv', p: { id: conv } }]; this.ui.scrollBottom = true; return this.render(); }
      case 'push': return this.push(el.dataset.sub, { id });
      case 'play': { const k = el.dataset.k; const src = this.audioSrc(k); if (src) this.playItem(k, src.url, src.transcript, src.dur); if (!this.preview) this.log('audio', `Ouviu áudio: ${src?.title || ''}`); return; }
      case 'bubmenu': {
        const m = this.msgs.find((x) => x.id === id); if (!m) return;
        if (m.status === 'failed' && m.from === 'me') { if (this.noService()) { this.toast('Ainda sem serviço'); return; } this.store.patch(P.msg(this.id, id), { status: 'sent', at: Date.now() }); return; }
        if (e.target.closest('.aplay,.mimg')) return;
        if (m.deleted) return;
        this.ui.sheet = { title: 'Mensagem', items: [{ label: 'Marcar como pista', icon: 'star', fn: () => this.addClue(`Mensagem de ${this.convTitle(this.ph.convs?.[m.conv])}`, this.msgPreview(m), 'Mensagens') }, { label: 'Copiar texto', icon: 'copy', fn: () => { navigator.clipboard?.writeText(m.text || '').catch(() => {}); } }] };
        return this.render();
      }
      case 'sheetpick': { const it = this.ui.sheet?.items?.[Number(el.dataset.i)]; this.ui.sheet = null; this.render(); it?.fn?.(); return; }
      case 'sheetx': this.ui.sheet = null; return this.render();
      case 'promptx': this.ui.prompt = null; return this.render();
      case 'attach': return this.attachMenu(id);
      case 'viewimg': this.ui.sheet = { title: '', html: `<img class="sheet-img" src="${esc(safeUrl(el.dataset.url))}" alt="">`, items: [] }; return this.render();
      case 'album': this.ui.album = el.dataset.k; return this.render();
      case 'photoinfo': this.ui.photoInfo = !this.ui.photoInfo; return this.render();
      case 'markclue': return this.addClue(el.dataset.t, el.dataset.x, el.dataset.src);
      case 'openfolder': {
        const f = this.ph.folders?.[id]; if (!f) return;
        if (f.locked && !this.isOpen('fo', id)) return this.askPass(`Pasta “${f.name}” protegida`, f.hint, f.pass, () => { this.ui.opened['fo' + id] = 1; this.log('file', `Desbloqueou pasta ${f.name}`, { warn: true }); this.push('folder', { id }); }, `pasta ${f.name}`);
        this.log('file', `Abriu pasta ${f.name}`); return this.push('folder', { id });
      }
      case 'openfile': {
        const f = this.ph.files?.[id]; if (!f) return;
        if (f.locked && !this.isOpen('fi', id)) return this.askPass(`“${f.name}” está protegido`, f.hint, f.pass, () => { this.ui.opened['fi' + id] = 1; this.log('file', `Desbloqueou arquivo ${f.name}`, { warn: true }); this.push('file', { id }); }, `arquivo ${f.name}`);
        this.log('file', `Abriu arquivo ${f.name}${f.secret ? ' (CONFIDENCIAL)' : ''}`, { warn: !!f.secret }); return this.push('file', { id });
      }
      case 'brhome': this.ui.br = { mode: 'home' }; return this.render();
      case 'brhist': this.ui.br.mode = 'history'; return this.render();
      case 'nav': return this.navigate(el.dataset.url, true);
      case 'newnote': { const nid = uid('n'); this.patch({ notes: { [nid]: { title: '', body: '', by: 'player', at: Date.now() } } }); this.ph.notes = { ...(this.ph.notes || {}), [nid]: { title: '', body: '', by: 'player', at: Date.now() } }; this.log('note', 'Criou uma nota'); return this.push('note', { id: nid }); }
      case 'delnote': this.patch({ notes: { [id]: null } }); this.log('note', 'Excluiu uma nota'); this.ui.stack.pop(); return this.render();
      case 'chk': {
        const n = this.ph.notes?.[id]; if (!n) return; let i = -1; const idx = Number(el.dataset.i);
        const body = String(n.body).split('\n').map((l) => { if (/^\s*\[( |x)\] /i.test(l)) { i++; if (i === idx) return l.replace(/\[( |x)\]/i, (m, c) => (c.toLowerCase() === 'x' ? '[ ]' : '[x]')); } return l; }).join('\n');
        this.patch({ notes: { [id]: { body } } }); return;
      }
      case 'calday': this.ui.calDay = el.dataset.k; return this.render();
      case 'calm': this.ui.calOff = (this.ui.calOff || 0) + Number(el.dataset.d); return this.render();
      case 'newev': return this.newEventSheet();
      case 'record': return this.record(async (url, dur) => { await this.patch({ recs: { [uid('r')]: { title: 'Gravação ' + fmtDT(this.now()), url, dur, by: 'player', at: Date.now() } } }); this.log('rec', `Gravou um áudio (${dur}s)`, { warn: true }); });
      case 'chgpw': return this.changePwSheet();
      case 'newclue': return this.newClueSheet();
      case 'delclue': this.patch({ clues: { [id]: null } }); return;
    }
  }
  audioSrc(k) {
    const t = k[0], id = k.slice(1);
    if (t === 'm') { const m = this.msgs.find((x) => x.id === id); return m && { url: m.url, transcript: m.transcript || m.text, dur: m.dur, title: 'mensagem de voz' }; }
    if (t === 'r') { const r = this.ph.recs?.[id]; return r && { url: r.url, transcript: r.transcript, dur: r.dur, title: r.title }; }
    if (t === 'f') { const f = this.ph.files?.[id]; return f && { url: f.url, transcript: f.transcript || f.text, dur: f.dur, title: f.name }; }
  }
  ensureConv(contactId) {
    const ex = live(this.ph.convs).find((c) => c.contactId === contactId && !c.anon);
    if (ex) return ex.id;
    const ct = this.ph.contacts?.[contactId]; const id = 'c_' + slug(ct?.name || contactId);
    const conv = { contactId, title: ct?.name || '', avatar: ct?.avatar || '', anon: false, noReply: false, order: Date.now() };
    this.ph.convs = { ...(this.ph.convs || {}), [id]: conv };
    this.patch({ convs: { [id]: conv } });
    return id;
  }
  askPass(title, hint, pass, ok, what) {
    this.ui.prompt = { title, hint, type: /^\d+$/.test(String(pass)) ? 'tel' : 'password', check: (v) => { if (String(v).trim().toLowerCase() === String(pass).trim().toLowerCase()) { this.ui.prompt = null; ok(); return true; } this.log('file', `Senha errada para ${what}: "${v}"`, { warn: true }); Sound.play('error'); return false; } };
    this.render();
  }
  attachMenu(convId) {
    const gal = live(this.ph.gallery).sort((x, y) => y.at - x.at).slice(0, 12);
    this.ui.sheet = { title: 'Anexar', html: `<div class="pick-g">${gal.map((g) => `<button class="pick" data-a="sendimg" data-id="${esc(g.id)}" data-conv="${esc(convId)}"><img src="${esc(safeUrl(g.url))}" alt=""></button>`).join('')}</div><label class="sh-item">${icon('mic')} Enviar áudio (arquivo)<input type="file" accept="audio/*" data-file="msgaudio" data-conv="${esc(convId)}" hidden></label><label class="sh-item">${icon('image')} Enviar imagem (arquivo)<input type="file" accept="image/*" data-file="msgimg" data-conv="${esc(convId)}" hidden></label>`, items: [{ label: this.ui.recording ? 'Parar gravação e enviar' : 'Gravar mensagem de voz', icon: 'rec', fn: () => this.record((url, dur) => this.sendMsg(convId, { kind: 'audio', url, dur })) }] };
    this.render();
    this.root.querySelectorAll('[data-a="sendimg"]').forEach((b) => b.addEventListener('click', (ev) => { ev.stopPropagation(); const g = this.ph.gallery?.[b.dataset.id]; this.ui.sheet = null; if (g) this.sendMsg(b.dataset.conv, { kind: 'image', url: g.url, text: '' }); }));
  }
  newEventSheet() {
    this.ui.sheet = { title: 'Novo evento', html: `<input class="pin-in" data-keep="evt" placeholder="Título" aria-label="Título"><input class="pin-in" type="time" data-keep="evh" value="12:00" aria-label="Hora">`, items: [{ label: 'Salvar no dia selecionado', icon: 'calendar', fn: () => {} }] };
    this.render();
    const btn = this.root.querySelector('[data-a="sheetpick"]');
    btn.dataset.a = ''; btn.addEventListener('click', () => {
      const t = this.root.querySelector('[data-keep="evt"]').value.trim(); const h = this.root.querySelector('[data-keep="evh"]').value || '12:00';
      if (!t) return;
      const d = new Date(this.ui.calDay || new Date(this.now()).toDateString()); const [hh, mm] = h.split(':'); d.setHours(+hh, +mm, 0, 0);
      this.patch({ cal: { [uid('e')]: { title: t, at: d.getTime(), note: '', by: 'player' } } }); this.log('cal', `Criou evento: ${t}`);
      this.ui.sheet = null; this.render();
    });
  }
  newClueSheet() {
    this.ui.sheet = { title: 'Nova pista', html: `<input class="pin-in" data-keep="clt" placeholder="Título" aria-label="Título"><textarea class="pin-in" data-keep="clx" rows="3" placeholder="O que você descobriu?" aria-label="Descrição"></textarea>`, items: [{ label: 'Registrar pista', icon: 'star' }] };
    this.render();
    const btn = this.root.querySelector('[data-a="sheetpick"]');
    btn.dataset.a = ''; btn.addEventListener('click', () => { const t = this.root.querySelector('[data-keep="clt"]').value.trim(); const x = this.root.querySelector('[data-keep="clx"]').value.trim(); if (!t) return; this.ui.sheet = null; this.addClue(t, x, 'Anotação'); });
  }
  changePwSheet() {
    if (!this.dev.perm?.password) { this.toast('Gerenciado pela organização'); return; }
    this.ui.sheet = { title: 'Senha de bloqueio', html: `<select class="pin-in" data-keep="pwt" aria-label="Tipo"><option value="swipe">Nenhuma (deslizar)</option><option value="pin">PIN numérico</option><option value="password">Senha</option></select><input class="pin-in" data-keep="pwv" placeholder="Nova senha / PIN" aria-label="Nova senha">`, items: [{ label: 'Salvar', icon: 'lock' }] };
    this.render();
    const btn = this.root.querySelector('[data-a="sheetpick"]');
    btn.dataset.a = ''; btn.addEventListener('click', () => { const t = this.root.querySelector('[data-keep="pwt"]').value; const v = this.root.querySelector('[data-keep="pwv"]').value.trim(); if (t !== 'swipe' && !v) return; if (t === 'pin' && !/^\d{4,8}$/.test(v)) { this.toast('PIN: 4 a 8 dígitos'); return; } this.patch({ dev: { lockType: t, lockCode: t === 'swipe' ? '' : v } }); this.log('set', `Alterou a senha de bloqueio (${t})`, { warn: true }); this.ui.sheet = null; this.render(); });
  }
  async sendMsg(conv, m) {
    if (this.preview) return;
    const id = uid('m');
    const failed = this.noService();
    await this.store.set(P.msg(this.id, id), { conv, from: 'me', kind: 'text', text: '', at: Date.now(), status: failed ? 'failed' : 'sent', ...m });
    this.log('msg', `Enviou para ${this.convTitle(this.ph.convs?.[conv])}: "${m.kind === 'text' ? m.text : m.kind === 'audio' ? '[áudio]' : '[imagem]'}"${failed ? ' (falhou: sem serviço)' : ''}`, { warn: true, conv });
    if (failed) Sound.play('error');
    this.ui.scrollBottom = true;
  }
  pressPower() {
    if (this.dev.power === 'off' || this.ui.call) return;
    if (this.ui.unlocked) { this.ui.unlocked = false; this.ui.lockPad = false; this.ui.screen = 'lock'; this.log('lock', 'Bloqueou o celular'); }
    this.render(); this.sendStatus();
  }

  onInput(e) {
    const el = e.target;
    if (el.dataset.c === 'msgQ') { this.ui.msgQ = el.value; return this.render(); }
    if (el.dataset.c === 'brightness' || el.dataset.c === 'volume') {
      const k = el.dataset.c; const v = Number(el.value);
      if (k === 'brightness') this.$('.dim').style.opacity = String(Math.max(0, (100 - v) / 100 * 0.75)); else Sound.volume = v / 100;
      clearTimeout(this['sl' + k]); this['sl' + k] = setTimeout(() => this.patch({ dev: { [k]: v } }), 350);
      return;
    }
    if (el.dataset.note) { clearTimeout(this.noteT); const id = el.dataset.note, f = el.dataset.f, v = el.value; this.noteT = setTimeout(() => { this.patch({ notes: { [id]: { [f]: v, at: Date.now() } } }); }, 700); }
  }
  async onChange(e) {
    const el = e.target;
    if (el.dataset.tg) { const k = el.dataset.tg; if (!this.dev.perm?.[k]) return; this.patch({ dev: { [k]: el.checked } }); this.log('set', `${el.checked ? 'Ativou' : 'Desativou'} ${k}`); return; }
    if (el.dataset.c === 'ringtone') { this.patch({ dev: { ringtone: el.value } }); Sound.play('ring', el.value); return; }
    if (el.dataset.file) {
      const f = el.files?.[0]; if (!f || this.preview) return;
      this.ui.busy = 'Enviando…'; this.ui.sheet = null; this.render();
      try {
        const url = await this.store.upload(f);
        if (el.dataset.file === 'recfile') { await this.patch({ recs: { [uid('r')]: { title: f.name.replace(/\.\w+$/, ''), url, dur: 0, by: 'player', at: Date.now() } } }); this.log('rec', `Anexou gravação ${f.name}`, { warn: true }); }
        if (el.dataset.file === 'msgaudio') await this.sendMsg(el.dataset.conv, { kind: 'audio', url, dur: 0 });
        if (el.dataset.file === 'msgimg') await this.sendMsg(el.dataset.conv, { kind: 'image', url, text: '' });
      } catch (err) { this.toast(err.message); }
      this.ui.busy = ''; this.render();
    }
  }
  submit(form) {
    const k = form.dataset.aSubmit;
    if (k === 'send') { const inp = form.querySelector('.cin'); const t = inp.value.trim(); if (!t) return; inp.value = ''; this.sendMsg(form.dataset.id, { kind: 'text', text: t }); }
    if (k === 'pw') { const v = form.querySelector('input').value; form.querySelector('input').value = ''; this.tryUnlock(v); }
    if (k === 'go') { const v = form.querySelector('input').value.trim(); if (v) { form.querySelector('input').value = ''; this.navigate(v); } }
    if (k === 'prompt') { const inp = form.querySelector('input'); const v = inp.value; inp.value = ''; if (!this.ui.prompt?.check(v)) { this.ui.prompt && (this.ui.prompt.err = 'Senha incorreta'); this.render(); } }
  }
  onPointerDown(e) {
    const sw = e.target.closest('[data-swipe]'); if (sw) this.swipeY = e.clientY; else this.swipeY = null;
    const sb = e.target.closest('.sb'); if (sb) this.pullY = e.clientY;
  }
  onPointerUp(e) {
    if (this.swipeY != null && this.swipeY - e.clientY > 60) { this.swipeY = null; this.tryUnlock(); }
  }
  bindPattern() {
    const pat = this.$('.pattern'); if (!pat || pat._b) return; pat._b = true;
    let seq = [], drawing = false;
    const svgEl = pat.querySelector('svg');
    const center = (d) => { const r = d.getBoundingClientRect(), pr = pat.getBoundingClientRect(); return [((r.left + r.width / 2 - pr.left) / pr.width) * 300, ((r.top + r.height / 2 - pr.top) / pr.height) * 300]; };
    const draw = () => { const pts = seq.map((i) => center(pat.querySelector(`[data-i="${i}"]`))); svgEl.innerHTML = pts.length > 1 ? `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" />` : ''; pat.querySelectorAll('.pdot').forEach((d) => d.classList.toggle('on', seq.includes(Number(d.dataset.i)))); };
    const hit = (x, y) => { const el = document.elementFromPoint(x, y)?.closest?.('.pdot'); if (el && pat.contains(el)) { const i = Number(el.dataset.i); if (!seq.includes(i)) { seq.push(i); Sound.play('tap'); draw(); } } };
    pat.addEventListener('pointerdown', (e) => { drawing = true; seq = []; pat.setPointerCapture(e.pointerId); hit(e.clientX, e.clientY); e.preventDefault(); });
    pat.addEventListener('pointermove', (e) => { if (drawing) hit(e.clientX, e.clientY); });
    const end = () => { if (!drawing) return; drawing = false; const code = seq.join(''); seq = []; setTimeout(draw, 300); if (code.length >= 3) this.tryUnlock(code); };
    pat.addEventListener('pointerup', end); pat.addEventListener('pointercancel', end);
  }
}
