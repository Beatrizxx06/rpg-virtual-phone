// RPG Virtual Phone — camada de dados
// Três motores com a mesma interface:
//  - firebase : Firestore + Storage + Auth (uso real, vários aparelhos) — ative em js/config.js
//  - claude   : banco em tempo real do artifact publicado no Claude
//  - local    : localStorage + abas do mesmo navegador (teste offline)
import { FIREBASE_CONFIG } from './config.js';
import { clone, deepMerge, uid, compressImage, readAsDataURL } from './util.js';

// Fila: uma escrita por documento de cada vez
function makeQueue() {
  const q = new Map();
  return (path, fn) => {
    const prev = q.get(path) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    q.set(path, next);
    next.finally(() => { if (q.get(path) === next) q.delete(path); });
    return next;
  };
}
const clean = (o) => JSON.parse(JSON.stringify(o ?? {}));

let _store = null;
export async function connect({ role } = {}) {
  if (_store) { if (role === 'player' && _store.ensurePlayer) await _store.ensurePlayer(); return _store; }
  if (FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey) _store = await firebaseStore(role);
  else if (typeof window.claude?.use === 'function') _store = (await claudeStore(role)) || localStore(role);
  else _store = localStore(role);
  return _store;
}

// =============== CLAUDE (artifact) =================
async function claudeStore(role) {
  const withTimeout = (p) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), 10000))]);
  const db = await withTimeout(window.claude.use('db'));
  if (!db) return null;
  const user = await withTimeout(window.claude.use('user'));
  const assets = await withTimeout(window.claude.use('assets'));
  const downloads = await withTimeout(window.claude.use('downloads'));
  const id = (user && (await user.id())) || null;
  const canEdit = user ? !!(await user.canEdit()) : false;
  const queue = makeQueue();
  const snap = (s) => (s && s.exists ? clone(s.data()) : null);
  const build = (col, opt = {}) => {
    let q = db.collection(col);
    for (const w of opt.where || []) q = q.where(...w);
    if (opt.orderBy) q = q.orderBy(opt.orderBy, opt.dir || 'asc');
    if (opt.limit) q = q.limit(opt.limit);
    return q;
  };
  return {
    kind: 'claude', label: 'Banco em tempo real do Claude', uid: id, canBeMaster: canEdit,
    realMulti: true,
    async get(path) { return snap(await db.doc(path).get()); },
    set(path, obj) { return queue(path, () => db.doc(path).set(clean(obj))); },
    patch(path, obj) {
      return queue(path, async () => {
        try { await db.doc(path).update(clean(obj)); }
        catch (e) {
          const cur = snap(await db.doc(path).get());
          if (!cur) await db.doc(path).set(clean(obj)); else throw e;
        }
      });
    },
    del(path) { return queue(path, () => db.doc(path).delete()); },
    async list(col, opt) { const s = await build(col, opt).get(); return s.docs.map((d) => ({ ...clone(d.data()), _id: d.id })); },
    watchDoc(path, cb, err) { return db.doc(path).onSnapshot((s) => cb(snap(s), s.metadata), (e) => err?.(e)); },
    watchCol(col, opt, cb, err) { return build(col, opt).onSnapshot((s) => cb(s.docs.map((d) => ({ ...clone(d.data()), _id: d.id }))), (e) => err?.(e)); },
    async upload(file) {
      if (file.type?.startsWith('image/')) file = await compressImage(file);
      if (assets) { const r = await assets.upload(file); return r.url || '/_blob/' + r.id; }
      if (file.size < 150000) return readAsDataURL(file);
      throw new Error('Envio de arquivos grandes indisponível para este usuário. Use arquivos menores que 150 KB.');
    },
    async download(filename, data) {
      if (!downloads) throw new Error('Download indisponível aqui — use "Copiar".');
      await downloads.save({ filename, data });
    },
  };
}

// =============== LOCAL (mesmo navegador) =================
function localStore(role) {
  const KEY = 'rvp-local-db-v1';
  let data = {};
  let mem = false;
  const load = () => { try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { mem = true; } };
  const save = () => { if (mem) return; try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('localStorage cheio', e); throw new Error('Armazenamento local cheio. Remova imagens grandes ou use o Firebase.'); } };
  load();
  let myId;
  try { myId = sessionStorage.getItem('rvp-uid') || uid('p'); sessionStorage.setItem('rvp-uid', myId); } catch { myId = uid('p'); }
  const docW = new Map(), colW = new Set();
  const parentOf = (p) => p.split('/').slice(0, -1).join('/');
  const match = (d, w) => { const [f, op, v] = w; const x = d[f]; switch (op) { case '==': return x === v; case '!=': return x !== v; case '<': return x < v; case '<=': return x <= v; case '>': return x > v; case '>=': return x >= v; case 'in': return v.includes(x); case 'array-contains': return Array.isArray(x) && x.includes(v); default: return true; } };
  const query = (col, opt = {}) => {
    let arr = Object.entries(data).filter(([p]) => parentOf(p) === col).map(([p, d]) => ({ ...clone(d), _id: p.split('/').pop() }));
    for (const w of opt.where || []) arr = arr.filter((d) => match(d, w));
    if (opt.orderBy) arr.sort((a, b) => ((a[opt.orderBy] ?? Infinity) > (b[opt.orderBy] ?? Infinity) ? 1 : -1) * (opt.dir === 'desc' ? -1 : 1));
    if (opt.limit) arr = arr.slice(0, opt.limit);
    return arr;
  };
  const emit = (changed) => {
    for (const [p, set] of docW) if (!changed || changed === p) for (const cb of set) cb(clone(data[p] ?? null), {});
    for (const w of colW) if (!changed || parentOf(changed) === w.col) w.cb(query(w.col, w.opt));
  };
  window.addEventListener('storage', (e) => { if (e.key === KEY) { load(); emit(); } });
  const write = (p) => { save(); setTimeout(() => emit(p), 0); };
  return {
    kind: 'local', label: 'Modo local (este navegador)', uid: myId, canBeMaster: true, realMulti: false,
    async get(p) { return clone(data[p] ?? null); },
    async set(p, o) { data[p] = clean(o); write(p); },
    async patch(p, o) { data[p] = deepMerge(data[p] || {}, clean(o)); write(p); },
    async del(p) { delete data[p]; write(p); },
    async list(col, opt) { return query(col, opt); },
    watchDoc(p, cb) { if (!docW.has(p)) docW.set(p, new Set()); docW.get(p).add(cb); setTimeout(() => cb(clone(data[p] ?? null), {}), 0); return () => docW.get(p)?.delete(cb); },
    watchCol(col, opt, cb) { const w = { col, opt, cb }; colW.add(w); setTimeout(() => cb(query(col, opt)), 0); return () => colW.delete(w); },
    async upload(file) {
      if (file.type?.startsWith('image/')) file = await compressImage(file, 1000, 0.75);
      if (file.size > 2.5e6) throw new Error('No modo local o limite é 2,5 MB por arquivo. Configure o Firebase para arquivos maiores.');
      return readAsDataURL(file);
    },
    async download(filename, text) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    },
  };
}

// =============== FIREBASE =================
async function firebaseStore(role) {
  const V = '10.12.2';
  const base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{ initializeApp }, fa, fs, st] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js'), import(base + 'firebase-storage.js'),
  ]);
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = fa.getAuth(app);
  const db = fs.getFirestore(app);
  const storage = st.getStorage(app);
  const queue = makeQueue();
  await new Promise((r) => { const u = fa.onAuthStateChanged(auth, () => { u(); r(); }); });
  const build = (col, opt = {}) => {
    const parts = [];
    for (const w of opt.where || []) parts.push(fs.where(...w));
    if (opt.orderBy) parts.push(fs.orderBy(opt.orderBy, opt.dir || 'asc'));
    if (opt.limit) parts.push(fs.limit(opt.limit));
    return fs.query(fs.collection(db, col), ...parts);
  };
  const store = {
    kind: 'firebase', label: 'Firebase (tempo real)', realMulti: true,
    get uid() { return auth.currentUser?.uid || null; },
    canBeMaster: true,
    get needsLogin() { return !auth.currentUser || auth.currentUser.isAnonymous; },
    async loginMaster(email, pass) {
      try { await fa.signInWithEmailAndPassword(auth, email, pass); }
      catch (e) {
        if (/user-not-found|invalid-credential/.test(e.code || '')) {
          try { await fa.createUserWithEmailAndPassword(auth, email, pass); }
          catch (e2) { throw new Error(e2.code === 'auth/email-already-in-use' ? 'Senha incorreta.' : e2.message); }
        } else throw e;
      }
    },
    async logout() { await fa.signOut(auth); },
    async ensurePlayer() { if (!auth.currentUser) await fa.signInAnonymously(auth); },
    async get(p) { const s = await fs.getDoc(fs.doc(db, p)); return s.exists() ? s.data() : null; },
    set(p, o) { return queue(p, () => fs.setDoc(fs.doc(db, p), clean(o))); },
    patch(p, o) { return queue(p, () => fs.setDoc(fs.doc(db, p), clean(o), { merge: true })); },
    del(p) { return queue(p, () => fs.deleteDoc(fs.doc(db, p))); },
    async list(col, opt) { const s = await fs.getDocs(build(col, opt)); return s.docs.map((d) => ({ ...d.data(), _id: d.id })); },
    watchDoc(p, cb, err) { return fs.onSnapshot(fs.doc(db, p), (s) => cb(s.exists() ? s.data() : null, s.metadata), err); },
    watchCol(col, opt, cb, err) { return fs.onSnapshot(build(col, opt), (s) => cb(s.docs.map((d) => ({ ...d.data(), _id: d.id }))), err); },
    async upload(file) {
      const orig = file;
      if (file.type?.startsWith('image/')) file = await compressImage(file, 1600, 0.85);
      try {
        const r = st.ref(storage, `media/${auth.currentUser?.uid || 'anon'}/${uid()}-${(file.name || 'arquivo').replace(/[^\w.-]/g, '_')}`);
        await st.uploadBytes(r, file, { contentType: file.type });
        return await st.getDownloadURL(r);
      } catch (e) {
        // Sem Storage ativo (plano gratuito): imagens viram dados compactados dentro do banco
        console.warn('Storage indisponível', e);
        if (orig.type?.startsWith('image/')) { const small = await compressImage(orig, 720, 0.6); return readAsDataURL(small); }
        if (orig.size < 120000) return readAsDataURL(orig);
        throw new Error('Para enviar áudios, vídeos e PDFs, ative o Storage no Firebase (veja o README).');
      }
    },
    async download(filename, text) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    },
  };
  if (role === 'player') await store.ensurePlayer();
  return store;
}

// =============== Caminhos =================
// rooms/{roomId}            sala (nome, código, senha opcional)
// cfg/master                senha do painel do mestre (somente mestre)
// ph/{phoneId}              estado do celular (phoneId = id do jogador, ou "npc-..." para aparelhos preparados)
// ph/{phoneId}/m/{msgId}    mensagens
// ph/{phoneId}/ev/{evId}    eventos da Central (tocar, vibrar, ligar...)
// ph/{phoneId}/lg/{logId}   registro de ações do jogador
export const P = {
  room: (id) => `rooms/${id}`,
  rooms: 'rooms',
  master: 'cfg/master',
  phone: (id) => `ph/${id}`,
  phones: 'ph',
  msgs: (id) => `ph/${id}/m`,
  msg: (id, m) => `ph/${id}/m/${m}`,
  evs: (id) => `ph/${id}/ev`,
  ev: (id, e) => `ph/${id}/ev/${e}`,
  logs: (id) => `ph/${id}/lg`,
  log: (id, l) => `ph/${id}/lg/${l}`,
};
