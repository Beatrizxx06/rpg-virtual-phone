// RPG Virtual Phone — modelos e dados de demonstração
// Campanha de exemplo (original): "Vigília em Vila Aurora"
import { uid, slug } from './util.js';

const svg = (w, h, body) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`);

// ---------- Papéis de parede ----------
export const WALLPAPERS = {
  neblina: svg(400, 860, `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2a2f"/><stop offset=".6" stop-color="#0d1517"/><stop offset="1" stop-color="#050808"/></linearGradient><radialGradient id="m" cx=".5" cy=".35" r=".5"><stop offset="0" stop-color="#c7d6d2" stop-opacity=".35"/><stop offset="1" stop-color="#c7d6d2" stop-opacity="0"/></radialGradient></defs><rect width="400" height="860" fill="url(#g)"/><circle cx="200" cy="300" r="260" fill="url(#m)"/><g fill="#06090a">${Array.from({ length: 14 }, (_, i) => `<path d="M${i * 32 - 10} 860 L${i * 32 + 6} ${560 + (i * 37) % 120} L${i * 32 + 22} 860z"/>`).join('')}</g><rect y="620" width="400" height="240" fill="#0b1113" opacity=".6"/>`),
  noite: svg(400, 860, `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1026"/><stop offset="1" stop-color="#1d1230"/></linearGradient></defs><rect width="400" height="860" fill="url(#g)"/>${Array.from({ length: 60 }, (_, i) => `<circle cx="${(i * 97) % 400}" cy="${(i * 53) % 520}" r="${(i % 3) * 0.6 + 0.5}" fill="#fff" opacity="${0.3 + (i % 5) / 10}"/>`).join('')}<circle cx="300" cy="150" r="46" fill="#efe9d8"/><circle cx="318" cy="140" r="44" fill="#121735"/><path d="M0 700 Q100 640 200 690 T400 660 V860 H0z" fill="#0a0716"/>`),
  sangue: svg(400, 860, `<defs><radialGradient id="g" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#5a0d12"/><stop offset=".7" stop-color="#1a0405"/><stop offset="1" stop-color="#080102"/></radialGradient></defs><rect width="400" height="860" fill="url(#g)"/><g fill="none" stroke="#c23a34" stroke-width="2" opacity=".55"><circle cx="200" cy="360" r="110"/><circle cx="200" cy="360" r="80"/><path d="M200 250 L295 415 L105 415z"/><path d="M200 470 L105 305 L295 305z" opacity=".5"/></g>`),
  aurora: svg(400, 860, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e3b43"/><stop offset=".5" stop-color="#1d6b5a"/><stop offset="1" stop-color="#2b1f4d"/></linearGradient></defs><rect width="400" height="860" fill="url(#g)"/><path d="M-40 300 C100 200 200 420 440 260 V420 C220 560 120 340 -40 470z" fill="#8ff0c9" opacity=".18"/><path d="M-40 520 C120 430 260 640 440 500 V640 C260 760 120 560 -40 700z" fill="#b59cff" opacity=".14"/>`),
  estatica: svg(400, 860, `<filter id="n"><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="400" height="860" fill="#111"/><rect width="400" height="860" filter="url(#n)" opacity=".35"/><rect y="400" width="400" height="6" fill="#fff" opacity=".12"/>`),
  papel: svg(400, 860, `<rect width="400" height="860" fill="#e9e4d8"/><g stroke="#b9b2a2" stroke-width="1">${Array.from({ length: 40 }, (_, i) => `<line x1="0" y1="${i * 22 + 10}" x2="400" y2="${i * 22 + 10}"/>`).join('')}</g><line x1="60" y1="0" x2="60" y2="860" stroke="#c96a5d"/>`),
};

// ---------- Cenas da galeria (ilustrações próprias) ----------
export const SCENES = {
  corredor: svg(600, 800, `<rect width="600" height="800" fill="#141615"/><path d="M0 0 L230 300 L370 300 L600 0z" fill="#1f2321"/><path d="M0 800 L230 520 L370 520 L600 800z" fill="#0c0e0d"/><path d="M0 0 L230 300 L230 520 L0 800z" fill="#191c1a"/><path d="M600 0 L370 300 L370 520 L600 800z" fill="#171a18"/><rect x="230" y="300" width="140" height="220" fill="#060707"/><rect x="275" y="350" width="50" height="170" fill="#2a2e2b"/><ellipse cx="300" cy="380" rx="9" ry="12" fill="#0a0a0a"/><path d="M290 392 q10 -6 20 0 l6 128 h-32z" fill="#0a0a0a"/><rect x="0" y="0" width="600" height="800" fill="#3d5c47" opacity=".12"/><text x="24" y="776" font-family="monospace" font-size="22" fill="#e8e1c8" opacity=".75">03:14  ALA B</text>`),
  simbolo: svg(600, 600, `<rect width="600" height="600" fill="#cfc7b4"/><rect width="600" height="600" fill="#3b2d22" opacity=".08"/><g fill="none" stroke="#5b1411" stroke-width="7" stroke-linecap="round"><circle cx="300" cy="300" r="180"/><circle cx="300" cy="300" r="120" stroke-dasharray="20 14"/><path d="M300 140 L440 380 L160 380z"/><path d="M250 300 q50 -46 100 0 q-50 46 -100 0z"/><circle cx="300" cy="300" r="12" fill="#5b1411"/></g><text x="300" y="560" text-anchor="middle" font-family="serif" font-size="26" fill="#5b1411">NÃO OLHE PARA TRÁS</text>`),
  casa: svg(600, 800, `<rect width="600" height="800" fill="#0d1220"/><circle cx="470" cy="140" r="50" fill="#d8d2be" opacity=".85"/><path d="M0 640 H600 V800 H0z" fill="#070a10"/><path d="M150 640 V400 L300 280 L450 400 V640z" fill="#05070b"/><rect x="200" y="460" width="50" height="60" fill="#e8b85a"/><rect x="350" y="460" width="50" height="60" fill="#10141c"/><rect x="275" y="560" width="50" height="80" fill="#10141c"/><path d="M215 520 q10 -40 20 0z" fill="#000" opacity=".8"/><text x="24" y="776" font-family="monospace" font-size="22" fill="#e8e1c8" opacity=".7">RUA DAS PAINEIRAS, 71</text>`),
  floresta: svg(600, 800, `<rect width="600" height="800" fill="#1c2420"/><rect width="600" height="800" fill="#9fb3a5" opacity=".08"/>${Array.from({ length: 16 }, (_, i) => `<rect x="${i * 40 - 10}" y="0" width="${14 + (i % 3) * 8}" height="800" fill="#0b0f0d" opacity="${0.5 + (i % 4) / 8}"/>`).join('')}<ellipse cx="380" cy="430" rx="10" ry="13" fill="#000"/><path d="M370 444 h20 l8 150 h-36z" fill="#000"/><path d="M0 700 H600 V800 H0z" fill="#0a0d0b"/>`),
  bilhete: svg(600, 600, `<rect width="600" height="600" fill="#232323"/><path d="M90 80 L520 100 L500 520 L80 500z" fill="#efe8d6"/><g font-family="cursive, serif" fill="#2a1d14" font-size="34"><text x="130" y="210">se o telefone tocar</text><text x="130" y="270">às 3:14</text><text x="130" y="360" font-size="44" fill="#7a1612">NÃO ATENDA</text></g><path d="M130 400 q120 30 260 -10" stroke="#7a1612" stroke-width="4" fill="none"/>`),
  hospital: svg(600, 800, `<rect width="600" height="800" fill="#262b2a"/><rect x="80" y="260" width="440" height="420" fill="#121514"/><rect x="250" y="160" width="100" height="100" fill="#121514"/><path d="M290 180 h20 v25 h25 v20 h-25 v25 h-20 v-25 h-25 v-20 h25z" fill="#3c4241"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${110 + (i % 6) * 66}" y="${300 + Math.floor(i / 6) * 120}" width="36" height="60" fill="${i === 7 ? '#c9b26b' : '#1c201f'}"/>`).join('')}<rect x="270" y="580" width="60" height="100" fill="#050606"/><text x="300" y="740" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#9aa39f" letter-spacing="3">SÃO LÁZARO</text>`),
};

// ---------- Apps padrão ----------
export const APP_TYPES = {
  phone: 'Telefone', messages: 'Mensagens', gallery: 'Galeria', files: 'Arquivos', browser: 'Internet', notes: 'Notas', calendar: 'Calendário', recorder: 'Gravador', settings: 'Configurações', clues: 'Pistas', page: 'Página personalizada',
};
export function defaultApps() {
  const a = (type, name, icon, color, order, extra = {}) => ({ type, name, icon, color, order, hidden: false, ...extra });
  return {
    phone: a('phone', 'Telefone', 'phone', '#2fae66', 1),
    messages: a('messages', 'Mensagens', 'chat', '#2f7de1', 2),
    gallery: a('gallery', 'Galeria', 'image', '#e3922b', 3),
    browser: a('browser', 'Internet', 'globe', '#1793b5', 4),
    files: a('files', 'Arquivos', 'folder', '#5b6878', 5),
    notes: a('notes', 'Notas', 'note', '#d4a72c', 6),
    calendar: a('calendar', 'Calendário', 'calendar', '#d9463b', 7),
    recorder: a('recorder', 'Gravador', 'mic', '#c8407a', 8),
    clues: a('clues', 'Pistas', 'search', '#7356d6', 9),
    settings: a('settings', 'Configurações', 'gear', '#6b7280', 10),
  };
}

export function defaultDev(name = 'Jogador') {
  return {
    model: 'aurora', name: `Celular de ${name}`, ownerName: name, avatar: '', osName: 'Lumen OS',
    wallHome: WALLPAPERS.neblina, wallLock: WALLPAPERS.neblina,
    clock: { manual: false, base: 0, setAt: 0 }, battery: 78, charging: false,
    airplane: false, wifi: true, bt: false, signal: 4, carrier: 'Vértice', notif: true,
    lockType: 'swipe', lockCode: '', lockHint: '', errorMsg: 'Senha incorreta', lockMsg: '',
    dark: true, accent: '#c8463c', font: 'Manrope', iconStyle: 'rounded', layout: 'grid',
    brightness: 100, volume: 70, ringtone: 'classico', notifSound: 'classico',
    engine: 'Vigia', web404: 'Esta página não existe. Ou talvez não deveria existir.',
    investigation: false, power: 'on', bootText: '',
    perm: { wifi: true, bt: true, airplane: true, dark: true, brightness: true, volume: true, notif: true, password: false, ringtone: true, investigation: false },
  };
}

export function blankPhone({ owner = '', roomId = '', playerName = 'Jogador', number = '' } = {}) {
  return {
    owner, roomId, playerName, number: number || randomNumber(), createdAt: Date.now(),
    dev: defaultDev(playerName), apps: defaultApps(),
    contacts: {}, convs: {}, calls: {}, gallery: {}, files: {}, folders: {}, notes: {}, cal: {}, recs: {}, clues: {},
    web: { pages: {}, history: {} },
    status: {},
  };
}
export function randomNumber() { const r = (n) => Math.floor(Math.random() * n); return `(11) 9${r(9000) + 1000}-${r(9000) + 1000}`; }

// ---------- Conteúdo de demonstração ----------
export function demoPhone(opts) {
  const ph = blankPhone(opts);
  const now = Date.now();
  const H = 3600e3, D = 24 * H;
  ph.dev.lockMsg = '';
  ph.apps.veu = { type: 'page', name: 'Véu', icon: 'eye', color: '#5a1010', order: 11, hidden: true, content: '# Você foi escolhido\nA porta da Ala B abre às **03:14**.\n\nLeve o símbolo. Não leve ninguém.\n\n||A senha da pasta é a data do sumiço: 0417||' };
  const C = (name, number, extra = {}) => ({ name, number, avatar: '', unknown: false, callScript: [], ...extra });
  ph.contacts = {
    mae: C('Mãe', '(11) 98822-1043', { callScript: ['Oi, filho! Tá tudo bem?', 'Você sumiu desde ontem...', 'Me liga quando puder, tá? Te amo.'] }),
    lia: C('Lia Montenegro', '(11) 97311-5520', { callScript: ['Não fala nada. Só escuta.', 'Eles estão monitorando as ligações.', 'Me encontra no lugar de sempre.'] }),
    pacheco: C('Delegado Pacheco', '(11) 3344-0190'),
    icaro: C('Dr. Ícaro Menezes', '(11) 99001-7788'),
    oculto: C('Número oculto', 'Oculto', { unknown: true, callScript: ['...', '(respiração)', 'Você ainda está com ele?', 'Devolva o que não é seu.'] }),
  };
  ph.convs = {
    mae: { contactId: 'mae', title: 'Mãe', avatar: '', anon: false, noReply: false, order: 1 },
    lia: { contactId: 'lia', title: 'Lia Montenegro', avatar: '', anon: false, noReply: false, order: 2 },
    oculto: { contactId: 'oculto', title: 'Desconhecido', avatar: '', anon: true, noReply: false, order: 3 },
  };
  ph.calls = {
    c1: { name: 'Número oculto', number: 'Oculto', dir: 'missed', at: now - 5 * H, dur: 0, hidden: true },
    c2: { name: 'Mãe', number: '(11) 98822-1043', dir: 'in', at: now - 1 * D, dur: 184 },
    c3: { name: 'Lia Montenegro', number: '(11) 97311-5520', dir: 'out', at: now - 1.2 * D, dur: 47 },
    c4: { name: 'Número oculto', number: 'Oculto', dir: 'missed', at: now - 1.5 * D, dur: 0, hidden: true },
  };
  const G = (url, caption, album, at, meta = {}, extra = {}) => ({ url, caption, album, at, filter: 'none', meta, hiddenNote: '', ...extra });
  ph.gallery = {
    g1: G(SCENES.corredor, 'Ala B — alguém estava lá?', 'Investigação', now - 6 * H, { camera: 'Câmera traseira', local: 'Hospital São Lázaro', coords: '-23.5412, -46.7021', obs: 'ISO 3200 · 1/8 s' }, { filter: 'vhs', hiddenNote: 'Ampliando: a porta está aberta por dentro.' }),
    g2: G(SCENES.simbolo, 'Desenhado na parede do quarto 12', 'Investigação', now - 7 * H, { camera: 'Câmera traseira', local: 'Quarto 12', coords: '-23.5413, -46.7019' }, { hiddenNote: 'O triângulo aponta para o norte — direção da capela.' }),
    g3: G(SCENES.casa, 'Casa da Helena', 'Investigação', now - 1.1 * D, { camera: 'Câmera traseira', local: 'Rua das Paineiras, 71' }, { filter: 'noir' }),
    g4: G(SCENES.floresta, '', 'Recebidas', now - 2 * D, { camera: 'Desconhecida', local: '—', obs: 'Arquivo recebido de número oculto' }, { filter: 'night', hiddenNote: 'Há duas silhuetas, não uma.' }),
    g5: G(SCENES.bilhete, 'Achei isso no meu bolso', 'Recebidas', now - 3 * H, { camera: 'Câmera traseira', local: 'Casa' }),
    g6: G(SCENES.hospital, 'Antigo Hospital São Lázaro', 'Investigação', now - 2.2 * D, { camera: 'Câmera traseira', local: 'Estrada Velha, km 4' }),
  };
  ph.folders = {
    trabalho: { name: 'Trabalho', locked: false, pass: '', order: 1 },
    confidencial: { name: 'Confidencial', locked: true, pass: '0417', order: 2, hint: 'Data do desaparecimento (DDMM)' },
  };
  ph.files = {
    f1: { name: 'Pauta_reuniao.txt', kind: 'text', folder: 'trabalho', text: '# Pauta — Ordem de Vigília\n- Revisar relatos de Vila Aurora\n- Pedir acesso ao arquivo do hospital\n- [ ] Conversar com Dr. Ícaro\n- [x] Fotografar a Ala B', at: now - 3 * D, locked: false, pass: '', secret: false },
    f2: { name: 'Relatorio_Ocorrencia_0417.txt', kind: 'text', folder: 'confidencial', text: '# BOLETIM DE OCORRÊNCIA 0417/2026\n**Desaparecida:** Helena Duarte, 19 anos\n**Último local visto:** Estrada Velha, próximo ao antigo Hospital São Lázaro\n\nTestemunha relata "luzes acesas na Ala B", desativada desde 1998.\n\n> Nota do delegado: arquivar. Ordem superior.\n\n||Assinado: Dr. Í. Menezes — por que o médico assina um B.O.?||', at: now - 4 * D, locked: false, pass: '', secret: true },
    f3: { name: 'prontuario_paciente_12.txt', kind: 'text', folder: 'confidencial', text: '# PRONTUÁRIO — PACIENTE 12\nInternação: 14/03/1997\nAlta: **NÃO CONSTA**\n\nObservação: paciente desenha o mesmo símbolo repetidamente. Afirma que "o telefone chama de dentro da parede".', at: now - 5 * D, locked: true, pass: 'lazaro', hint: 'Nome do hospital, minúsculo', secret: true },
    f4: { name: 'mapa_ala_b.svg', kind: 'image', folder: '', url: SCENES.hospital, at: now - 2 * D, locked: false, pass: '', secret: false },
  };
  const W = (url, title, kind, body, extra = {}) => ({ url, title, kind, body, keywords: '', outlet: '', date: now - 3 * D, color: '#1f2937', ...extra });
  ph.web.pages = {
    w1: W('jornaldavila.com/desaparecimento', 'Estudante desaparece perto do antigo Hospital São Lázaro', 'news', 'Helena Duarte, 19 anos, foi vista pela última vez na noite de **17 de abril**, na Estrada Velha.\n\nA família afirma que ela recebeu uma ligação de número oculto às 3h14 e saiu de casa sem dizer para onde ia.\n\nA polícia não comenta o caso. Leia também: [Hospital abandonado vira ponto de vigília](jornaldavila.com/vigilia)', { outlet: 'Jornal da Vila', keywords: 'helena duarte desaparecimento hospital sao lazaro estrada velha 0417' }),
    w2: W('jornaldavila.com/vigilia', 'Hospital abandonado vira ponto de "vigília" noturna', 'news', 'Moradores relatam grupos encapuzados nos arredores do antigo São Lázaro.\n\n"Eles ficam em silêncio olhando para a Ala B", contou um vizinho.\n\n||Na foto do jornal, um dos encapuzados segura um celular igual ao seu.||', { outlet: 'Jornal da Vila', keywords: 'vigilia hospital encapuzados ala b seita' }),
    w3: W('menezesbio.com.br', 'Menezes Biotecnologia', 'site', '# Cuidar é observar.\nHá 30 anos a Menezes Biotecnologia investe em pesquisa neurológica.\n\n## Projetos\n- Programa Vigília (encerrado em 1998)\n- Centro de Sono Profundo\n\n[Área restrita](menezesbio.com.br/restrito)', { color: '#0f3d3a', keywords: 'menezes biotecnologia icaro empresa programa vigilia' }),
    w4: W('menezesbio.com.br/restrito', 'Acesso restrito', 'site', '# Acesso negado\nEste terminal registrou seu acesso.\n\n||Usuário do último login: HDUARTE||', { color: '#3d0f0f', keywords: 'restrito' }),
    w5: W('forumsombrio.net/t/telefone-314', 'Fórum: alguém mais recebe ligação às 3:14?', 'site', '**usuario_k:** toda noite. número oculto. só respiração.\n\n**anon77:** não atenda. minha prima atendeu.\n\n**anon77:** ela disse que a voz sabia o nome dela.\n\n**usuario_k:** qual o nome da sua prima?\n\n**anon77:** ||Helena||', { color: '#262626', keywords: 'ligacao 314 numero oculto telefone forum' }),
  };
  ph.web.history = { h1: { url: 'jornaldavila.com/desaparecimento', title: 'Estudante desaparece...', at: now - 8 * H } };
  ph.notes = {
    n1: { title: 'Coisas que sei', body: '- Helena sumiu dia 17/04\n- Ligação às 3:14 — sempre\n- O símbolo aparece no hospital e na casa\n- [ ] Descobrir quem é o Dr. Ícaro', by: 'gm', at: now - 2 * D, pinned: true },
    n2: { title: 'Lista', body: '[x] Lanterna\n[ ] Pilhas\n[ ] Pé de cabra\n[ ] Avisar a Lia', by: 'gm', at: now - 1 * D },
  };
  const ev = (title, at, extra = {}) => ({ title, at, note: '', mystery: false, remind: false, ...extra });
  ph.cal = {
    e1: ev('Encontro com Lia — café da praça', now + 1 * D, { note: 'Levar as fotos' }),
    e2: ev('ALA B', now + 2 * D - (new Date(now).getHours() * H) + 3.23 * H, { mystery: true, note: 'você sabe o que fazer', remind: true }),
    e3: ev('Aniversário da mãe', now + 9 * D),
    e4: ev('Helena — 19h', now - 11 * D, { note: 'Última mensagem dela' }),
  };
  ph.recs = {
    r1: { title: 'Gravação 0417', url: '', transcript: 'Se alguém estiver ouvindo isso... eu não consigo sair da Ala B. As portas mudam de lugar. O telefone continua tocando.', dur: 14, by: 'gm', at: now - 4 * D, found: true },
    r2: { title: 'Nota de voz', url: '', transcript: 'Lembrete: a senha é a data. Sempre a data.', dur: 4, by: 'gm', at: now - 2 * D },
  };
  ph.clues = {
    k1: { title: 'O horário 03:14', text: 'Todas as ligações e o evento no calendário apontam para 03:14.', source: 'Telefone', by: 'gm', at: now - 1 * D },
  };
  return ph;
}

export function demoMessages(now = Date.now()) {
  const H = 3600e3;
  const m = (conv, from, text, at, extra = {}) => ({ conv, from, text, kind: 'text', at, status: 'read', gmRead: true, ...extra });
  return [
    m('mae', 'npc', 'Filho, você vai vir almoçar domingo?', now - 26 * H),
    m('mae', 'me', 'Vou sim mãe', now - 25.8 * H),
    m('mae', 'npc', 'Vi no jornal sobre aquela menina... toma cuidado, tá?', now - 6 * H, { status: 'delivered' }),
    m('lia', 'npc', 'Conseguiu entrar na Ala B?', now - 8 * H),
    m('lia', 'me', 'Consegui tirar umas fotos. Tem um símbolo na parede', now - 7.9 * H),
    m('lia', 'npc', 'Igual ao do bilhete?', now - 7.8 * H),
    m('lia', 'npc', '', now - 7.7 * H, { kind: 'audio', transcript: 'Não fala disso por mensagem. Amanhã a gente conversa. E apaga essas fotos.', dur: 6 }),
    m('lia', 'npc', 'Apaga as fotos.', now - 7.6 * H, { deleted: true }),
    m('oculto', 'npc', 'Você entrou onde não devia.', now - 5 * H, { status: 'delivered' }),
    m('oculto', 'npc', 'Ela ainda está lá dentro.', now - 4.9 * H, { status: 'delivered', corrupt: 2 }),
  ];
}

export function demoRoom(masterId) {
  return { name: 'Vigília em Vila Aurora', code: 'AURORA', passHash: '', master: masterId || '', createdAt: Date.now(), joinMode: 'demo' };
}

export function roomCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 6 }, () => A[Math.floor(Math.random() * A.length)]).join(''); }
export { uid, slug };
