// RPG Virtual Phone — inicialização, rotas, login e entrada na sala
import { $, esc, icon, sha, uid, Sound } from './util.js';
import { connect, P } from './backend.js';
import { Phone } from './phone.js';
import { Master } from './master.js';
import { demoPhone, blankPhone, demoMessages } from './demo.js';

const app = $('#app');
let current = null;
const ss = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} } };

function teardown() { try { current?.destroy?.(); } catch {} current = null; Sound.stopAll(); document.body.className = ''; }
function route() {
  teardown();
  const h = location.hash.slice(1);
  if (h === 'mestre') return masterRoute();
  if (h === 'jogador') return playerRoute();
  return landing();
}
window.addEventListener('hashchange', route);

function shell(inner, cls = '') {
  document.body.className = 'pg ' + cls;
  app.innerHTML = `<div class="land">${inner}</div>`;
}
function busy(text) { shell(`<div class="card-c center"><div class="spinner"></div><p>${esc(text)}</p></div>`); }
function errorBox(title, text, back = true) { shell(`<div class="card-c"><h2>${esc(title)}</h2><p>${text}</p>${back ? '<a class="btn" href="#">Voltar</a>' : ''}</div>`); }

// ---------- início ----------
function landing() {
  shell(`
    <section class="hero">
      <div class="hero-copy">
        <h1>RPG Virtual Phone</h1>
        <p class="lead">Um celular de verdade dentro da sua campanha. O mestre controla ligações, mensagens, fotos, arquivos e sustos. Os jogadores vivem tudo na palma da mão.</p>
        <div class="choices">
          <a class="choice gm" href="#mestre">${icon('eye')}<span><b>Sou o mestre</b><em>Central de controle da campanha</em></span></a>
          <a class="choice pl" href="#jogador">${icon('phone')}<span><b>Sou jogador</b><em>Entrar com o código da sala</em></span></a>
        </div>
        <p class="hint">Primeira vez? Entre como mestre e toque em <b>Criar sala de demonstração</b>: ela já vem com um caso pronto e um celular de teste.</p>
      </div>
      <div class="hero-art" aria-hidden="true">
        <div class="mock"><div class="mock-scr">
          <div class="mock-t">03:14</div><div class="mock-d">sexta-feira, 17 de abril</div>
          <div class="mock-n red"><b>Número oculto</b><span>Ela ainda está lá dentro.</span></div>
          <div class="mock-n"><b>Lia Montenegro</b><span>Apaga as fotos.</span></div>
          <div class="mock-call"><span></span><span></span></div>
        </div></div>
      </div>
    </section>
    <section class="feats">
      ${[['bolt', 'Central de eventos', 'Faça o celular tocar, vibrar, perder sinal, desligar ou exibir mensagens na tela bloqueada — agora ou programado.'], ['chat', 'Mensagens nos dois sentidos', 'Áudios com voz sintética, mensagens que somem, texto corrompido, status de entrega e leitura.'], ['folder', 'Arquivos e segredos', 'Pastas com senha, documentos confidenciais, fotos com metadados e detalhes que só o modo investigação revela.'], ['list', 'Tudo registrado', 'Senhas tentadas, apps abertos, pesquisas e pistas encontradas chegam ao mestre em tempo real.']].map(([i, t, d]) => `<div class="feat">${icon(i)}<b>${t}</b><p>${d}</p></div>`).join('')}
    </section>
    <footer class="lfoot" id="be-line">Verificando armazenamento…</footer>`, 'landing');
  connect({ role: 'guest' }).then((s) => { const el = $('#be-line'); if (el) el.textContent = `Armazenamento: ${s.label}${s.kind === 'local' ? ' — para jogar em vários aparelhos, configure o Firebase (veja o README).' : ''}`; }).catch((e) => { const el = $('#be-line'); if (el) el.textContent = 'Falha ao conectar: ' + e.message; });
}

// ---------- mestre ----------
async function masterRoute() {
  busy('Conectando à central…');
  let store;
  try { store = await connect({ role: 'master' }); } catch (e) { return errorBox('Falha de conexão', esc(e.message)); }
  if (store.kind === 'firebase' && store.needsLogin) return firebaseLogin(store);
  if (store.kind === 'claude' && !store.canBeMaster) return errorBox('Acesso restrito', 'A Central do mestre só abre para o dono e os editores deste site. Se você é jogador, volte e toque em <b>Sou jogador</b>.');
  let cfg;
  try { cfg = await store.get(P.master); } catch (e) { cfg = null; }
  if (store.kind === 'firebase' && cfg && cfg.uid && cfg.uid !== store.uid) return errorBox('Acesso restrito', 'Esta conta não é a do mestre desta instalação.');
  if (!cfg || !cfg.passHash) return passForm(store, true);
  if (ss.get('rvp-gm') === cfg.passHash) return openMaster(store);
  return passForm(store, false, cfg);
}
function firebaseLogin(store) {
  shell(`<form class="card-c" id="fl"><h2>Entrar como mestre</h2><p class="muted">Use seu e-mail e uma senha. Na primeira vez a conta é criada automaticamente — e a primeira conta a entrar vira a do mestre.</p>
    <label class="fld"><span>E-mail</span><input type="email" id="fe" required autocomplete="email"></label>
    <label class="fld"><span>Senha</span><input type="password" id="fp" required minlength="6" autocomplete="current-password"></label>
    <p class="err" id="ferr"></p><button class="btn pri" type="submit">Entrar</button><a class="lnk" href="#">Voltar</a></form>`);
  $('#fl').onsubmit = async (e) => {
    e.preventDefault(); $('#ferr').textContent = 'Entrando…';
    try { await store.loginMaster($('#fe').value.trim(), $('#fp').value); masterRoute(); } catch (err) { $('#ferr').textContent = err.message; }
  };
}
function passForm(store, create, cfg) {
  shell(`<form class="card-c" id="pf"><div class="lock-ic">${icon('lock')}</div><h2>${create ? 'Crie a senha da central' : 'Central do mestre'}</h2>
    <p class="muted">${create ? 'Esta senha protege o painel. Os jogadores nunca devem saber.' : 'Digite a senha do painel.'}</p>
    <label class="fld"><span>Senha</span><input type="password" id="pw" required minlength="4" autocomplete="${create ? 'new-password' : 'current-password'}"></label>
    ${create ? '<label class="fld"><span>Repita a senha</span><input type="password" id="pw2" required minlength="4" autocomplete="new-password"></label>' : ''}
    <p class="err" id="perr"></p><button class="btn pri" type="submit">${create ? 'Criar e entrar' : 'Entrar'}</button><a class="lnk" href="#">Voltar</a></form>`);
  $('#pw').focus();
  $('#pf').onsubmit = async (e) => {
    e.preventDefault();
    const v = $('#pw').value;
    if (v.length < 4) { $('#perr').textContent = 'Use ao menos 4 caracteres.'; return; }
    const h = await sha(v);
    if (create) {
      if (v !== $('#pw2').value) { $('#perr').textContent = 'As senhas não conferem.'; return; }
      try { await store.set(P.master, { passHash: h, uid: store.uid || '', createdAt: Date.now() }); } catch (err) { $('#perr').textContent = 'Sem permissão para criar a central: ' + (err.message || err.code); return; }
    } else if (h !== cfg.passHash) { $('#perr').textContent = 'Senha incorreta.'; Sound.play('error'); return; }
    ss.set('rvp-gm', h); openMaster(store);
  };
}
function openMaster(store) {
  document.body.className = 'pg master';
  app.innerHTML = '<div id="mroot"></div>';
  current = new Master($('#mroot'), store, { onExit: () => { ss.set('rvp-gm', ''); location.hash = ''; } }).mount();
}

// ---------- jogador ----------
async function playerRoute() {
  busy('Ligando o aparelho…');
  let store;
  try { store = await connect({ role: 'player' }); } catch (e) { return errorBox('Falha de conexão', esc(e.message)); }
  if (!store.uid) return errorBox('Entre na sua conta', 'Para usar o celular você precisa estar conectado. Abra este link com a sua conta e tente de novo.');
  let ph = null;
  try { ph = await store.get(P.phone(store.uid)); } catch {}
  if (ph && ph.roomId && ss.get('rvp-switch') !== '1') return openPhone(store);
  joinForm(store, ph);
}
function joinForm(store, existing) {
  shell(`<form class="card-c" id="jf"><div class="lock-ic">${icon('phone')}</div><h2>Entrar na sala</h2>
    <p class="muted">Peça ao mestre o código da sala.</p>
    <label class="fld"><span>Código da sala</span><input id="jc" required autocomplete="off" autocapitalize="characters" placeholder="Ex.: AURORA"></label>
    <label class="fld"><span>Seu nome ou personagem</span><input id="jn" required autocomplete="nickname"></label>
    <label class="fld"><span>Senha da sala (se houver)</span><input id="jp" type="password" autocomplete="off"></label>
    <label class="fld"><span>Código do celular (opcional)</span><input id="jk" autocomplete="off" autocapitalize="characters" placeholder="Se o mestre preparou um aparelho para você"></label>
    ${existing?.roomId ? '<p class="warn">Você já tem um celular em outra sala. Entrar aqui substitui o conteúdo dele.</p>' : ''}
    <p class="err" id="jerr"></p><button class="btn pri" type="submit">Entrar</button>
    ${existing?.roomId ? '<button class="lnk" type="button" id="jback">Voltar ao meu celular</button>' : ''}<a class="lnk" href="#">Início</a></form>`);
  $('#jback') && ($('#jback').onclick = () => { ss.set('rvp-switch', ''); openPhone(store); });
  $('#jf').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('#jerr'); err.textContent = 'Procurando sala…';
    const code = $('#jc').value.trim().toUpperCase(); const name = $('#jn').value.trim(); const pass = $('#jp').value; const claim = $('#jk').value.trim().toUpperCase();
    try {
      const rooms = await store.list(P.rooms, { where: [['code', '==', code]] });
      const room = rooms[0];
      if (!room) { err.textContent = 'Sala não encontrada. Confira o código.'; return; }
      if (room.passHash && (await sha(pass)) !== room.passHash) { err.textContent = 'Senha da sala incorreta.'; return; }
      const uidv = store.uid; const roomId = room._id;
      err.textContent = 'Preparando seu celular…';
      const old = await store.list(P.msgs(uidv)).catch(() => []);
      for (const m of old) await store.del(P.msg(uidv, m._id)).catch(() => {});
      if (claim || room.joinMode === 'wait') {
        await store.set(P.phone(uidv), { pending: true, roomId, playerName: name, claimCode: claim, owner: uidv, createdAt: Date.now() });
      } else {
        const base = room.joinMode === 'blank' ? blankPhone({ owner: uidv, roomId, playerName: name }) : demoPhone({ owner: uidv, roomId, playerName: name });
        await store.set(P.phone(uidv), { ...base, pending: false });
        if (room.joinMode !== 'blank') for (const m of demoMessages()) await store.set(P.msg(uidv, uid('m')), m);
      }
      await store.set(P.log(uidv, uid('l')), { type: 'join', text: `${name} entrou na sala${claim ? ' com o código ' + claim : ''}`, at: Date.now(), warn: true });
      ss.set('rvp-switch', '');
      openPhone(store);
    } catch (e2) {
      err.textContent = store.kind === 'claude' ? 'Sem permissão para criar seu celular. Peça ao mestre para compartilhar este site com você como Colaborador.' : 'Falha: ' + (e2.message || e2.code);
    }
  };
}
function openPhone(store) {
  document.body.className = 'pg player';
  app.innerHTML = '<div id="proot" class="proot"></div><button class="exit-dot" id="exitdot" aria-label="Opções do jogador"></button>';
  current = new Phone($('#proot'), store, store.uid, { onRejoin: () => { ss.set('rvp-switch', '1'); route(); } }).mount();
  $('.device-wrap', app)?.classList.add('full');
  let taps = 0, tt;
  $('#exitdot').onclick = () => {
    taps++; clearTimeout(tt); tt = setTimeout(() => (taps = 0), 900);
    if (taps >= 3) { taps = 0; if (current) { current.ui.sheet = { title: 'Opções do jogador', items: [{ label: 'Entrar em outra sala', icon: 'users', fn: () => { ss.set('rvp-switch', '1'); route(); } }, { label: 'Voltar ao início do site', icon: 'back', fn: () => { location.hash = ''; } }] }; current.render(); } }
  };
}

route();

// rótulos das tabelas empilhadas no celular
new MutationObserver(() => { for (const c of document.querySelectorAll('.stack td:not([data-l])')) { let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan; c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || ''; } }).observe(document.body, { childList: true, subtree: true });
