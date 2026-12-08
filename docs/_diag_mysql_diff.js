/* 诊断：MySQL 冲突回读内容差异（找出 ensureSaveShape 回填导致的字段差异） */
const http = require('http');
const fs = require('fs');
const path = require('path');
const HOST = 'localhost', PORT = 3001;
const SOURCE = path.resolve(__dirname, '..', 'server', 'data', 'local-store.json');

function request(method, route, body, token) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? '' : JSON.stringify(body);
    const headers = { 'Content-Type': 'application/json' };
    if (data) headers['Content-Length'] = Buffer.byteLength(data);
    if (token) headers.Authorization = 'Bearer ' + token;
    const req = http.request({ host: HOST, port: PORT, path: route, method, headers }, res => {
      let buf = ''; res.on('data', c => buf += c);
      res.on('end', () => { try { resolve(JSON.parse(buf)); } catch (e) { resolve({ raw: buf }); } });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const post = (r, b, t) => request('POST', r, b, t);
const get = (r, t) => request('GET', r, undefined, t);

function diff(a, b, p, out) {
  p = p || '';
  out = out || [];
  const ta = a === null ? 'null' : Array.isArray(a) ? 'array' : typeof a;
  const tb = b === null ? 'null' : Array.isArray(b) ? 'array' : typeof b;
  if (ta !== tb) { out.push(`${p}: type ${ta} -> ${tb}`); return out; }
  if (ta === 'object' || ta === 'array') {
    const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
    for (const k of keys) diff(a?.[k], b?.[k], p ? `${p}.${k}` : k, out);
    return out;
  }
  if (a !== b) out.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  return out;
}

(async () => {
  const src = JSON.parse(fs.readFileSync(SOURCE, 'utf8'));
  const sample = src.saves.find(s => s && s.data && Array.isArray(s.data.team) && s.data.team.length);
  const uname = 'DIFF' + Date.now() + Math.random().toString(36).slice(2, 5);
  const login = await post('/api/auth/login', { username: uname, legacy: true });
  const token = login.data.token;
  const data = JSON.parse(JSON.stringify(sample.data));
  for (const m of [...(data.team || []), ...(data.storage || [])]) {
    if (!Array.isArray(m.pp) || m.pp.length !== m.skills.length) m.pp = m.skills.map(() => 20);
    if (m.status === undefined) m.status = null;
    if (typeof m.statusTurns !== 'number') m.statusTurns = 0;
    if (m.bond === undefined) m.bond = 0;
    if (m.abilityOverride === undefined) m.abilityOverride = null;
  }
  data.progress = { ...(data.progress || {}), flags: [...new Set([...(data.progress?.flags || []), 'balance:pp_v2', 'mysql:e2e'])] };
  const first = await post('/api/player/save', { version: 0, data }, token);
  console.log('first', first.code, first.data && first.data.version);
  const staleData = JSON.parse(JSON.stringify(data));
  staleData.profile = { ...staleData.profile, name: 'stale-device' };
  const stale = await post('/api/player/save', { version: 0, data: staleData }, token);
  console.log('stale', stale.code);
  const after = await get('/api/player/save', token);
  const d = diff(data, after.data.data);
  console.log('DIFF COUNT', d.length);
  console.log(d.slice(0, 25).join('\n'));
})().catch(e => { console.error(e); process.exit(1); });
