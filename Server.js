const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000;
const FILE = process.env.DATA_FILE || path.join(__dirname, 'dados.json');
const ORIGIN = process.env.ORIGIN || '*';
const ROOTS = new Set(['chat', 'equipe', 'contas', 'salas', 'correio']);
let db = {};
try { db = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {}
let dirty = false;
setInterval(() => { if (dirty) { dirty = false; fs.writeFile(FILE, JSON.stringify(db), () => {}); } }, 5000);

const hits = new Map();
setInterval(() => hits.clear(), 1000);
const ok = (ip) => { const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n <= 60; };

const get = (keys) => { let d = db; for (const k of keys) { if (d == null || typeof d !== 'object') return null; d = d[k]; } return d === undefined ? null : d; };
const set = (keys, v) => {
  let d = db; for (let i = 0; i < keys.length - 1; i++) { if (d[keys[i]] == null || typeof d[keys[i]] !== 'object') d[keys[i]] = {}; d = d[keys[i]]; }
  const last = keys[keys.length - 1];
  if (v === null) delete d[last]; else d[last] = v; dirty = true;
};
const push = () => Date.now().toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 8);

setInterval(() => {
  const now = Date.now();
  for (const r in db.salas || {}) {
    for (const id in db.salas[r].p || {}) if (now - (db.salas[r].p[id].t || 0) > 30000) delete db.salas[r].p[id];
    if (!Object.keys(db.salas[r].p || {}).length && !Object.keys(db.salas[r].hits || {}).length) delete db.salas[r];
  }
  const trim = (o) => { const ks = Object.keys(o).sort(); for (const k of ks.slice(0, Math.max(0, ks.length - 200))) delete o[k]; };
  if (db.chat) trim(db.chat);
  for (const t in db.equipe || {}) trim(db.equipe[t]);
  for (const id in db.correio || {}) for (const k in db.correio[id]) if (now - parseInt(k.slice(0, 9), 36) > 30 * 864e5) delete db.correio[id][k];
  dirty = true;
}, 15000);

http.createServer((req, res) => {
  const h = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET,PUT,POST,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': '*', 'Content-Type': 'application/json' };
  const send = (c, b) => { res.writeHead(c, h); res.end(JSON.stringify(b)); };
  if (req.method === 'OPTIONS') return send(204, null);
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
  if (!ok(ip)) return send(429, { error: 'devagar' });
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/' ) return send(200, { carti_fire: 'servidor ativo' });
  if (!u.pathname.endsWith('.json')) return send(404, { error: 'não encontrado' });
  const keys = u.pathname.slice(1, -5).split('/').filter(Boolean);
  if (!keys.length || !ROOTS.has(keys[0]) || keys.some((k) => !/^[\w\-$]{1,40}$/.test(k))) return send(403, { error: 'caminho bloqueado' });
  if (keys[0] === 'contas' && keys.length < 2) return send(403, { error: 'bloqueado' });
  if (keys[0] === 'salas' && keys.length < 3 && req.method !== 'GET') return send(403, { error: 'bloqueado' });
  let body = '';
  req.on('data', (c) => { body += c; if (body.length > 30000) req.destroy(); });
  req.on('end', () => {
    let v = null;
    if (body) { try { v = JSON.parse(body); } catch (e) { return send(400, { error: 'json inválido' }); } }
    const m = req.method;
    if (m === 'GET') {
      let d = get(keys);
      const lim = parseInt(u.searchParams.get('limitToLast'));
      if (lim > 0 && d && typeof d === 'object') { const o = {}; Object.keys(d).sort().slice(-lim).forEach((k) => (o[k] = d[k])); d = o; }
      return send(200, d);
    }
    if (m === 'PUT') {
      if (keys[0] === 'contas' && keys.length === 2 && get(keys) && get(keys).h) return send(409, { error: 'conta já existe' });
      set(keys, v); return send(200, v);
    }
    if (m === 'PATCH') { const d = get(keys) || {}; set(keys, Object.assign({}, d, v)); return send(200, v); }
    if (m === 'POST') { const k = push(); set([...keys, k], v); return send(200, { name: k }); }
    if (m === 'DELETE') { set(keys, null); return send(200, null); }
    send(405, { error: 'método' });
  });
}).listen(PORT, () => console.log('Carti Fire servidor na porta ' + PORT));
