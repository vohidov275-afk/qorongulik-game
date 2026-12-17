'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = { users: {}, tokens: {}, invites: [] };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB_FILE, 'utf8')) }; } catch {}
const rooms = new Map();
const now = () => Date.now();
const clean = s => String(s || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);
const publicUser = u => ({ username: u, friends: db.users[u]?.friends || [] });
function save() { const tmp = DB_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DB_FILE); }
function hashPassword(password, salt) { return crypto.scryptSync(String(password), salt, 64).toString('hex'); }
function tokenFor(user) { const token = crypto.randomBytes(32).toString('hex'); db.tokens[token] = user; save(); return token; }
function auth(req) { const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || ''); const user = m && db.tokens[m[1]]; if (!user || !db.users[user]) throw Object.assign(new Error('authRequired'), { status: 401 }); return user; }
function json(res, status, obj) { const body = JSON.stringify(obj); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) }); res.end(body); }
function fail(res, err) { json(res, err.status || 400, { e: err.message || 'serverError' }); }
function readBody(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', c => { raw += c; if (raw.length > 100_000) { reject(Object.assign(new Error('tooLarge'), { status: 413 })); req.destroy(); } }); req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(new Error('badJson'), { status: 400 })); } }); req.on('error', reject); }); }
function roomPublic(room) {
  const players = [...room.players.values()].map(p => ({ pid:p.pid, name:p.name, x:p.x, y:p.y, p:p.p, fl:p.fl, hid:p.hid, sp:p.sp, ord:p.ord }));
  return { code: room.code, host: room.host, players, base: room.base, en: room.en, world: room.world, chat: room.chat.slice(-40) };
}
function getRoom(code) { const r = rooms.get(String(code || '').toUpperCase()); if (!r) throw new Error('noRoom'); return r; }
function touchRoom(room) {
  const t = now();
  for (const [pid,p] of room.players) if (t - p.last > 15000) room.players.delete(pid);
  if (!room.players.has(room.host)) room.host = room.players.keys().next().value || '';
  if (!room.players.size) rooms.delete(room.code);
}
function makeCode() { const chars='ABCDEFGHJKLMNPQRSTUVWXYZ'; let c; do { c=Array.from({length:4},()=>chars[crypto.randomInt(chars.length)]).join(''); } while (rooms.has(c)); return c; }
async function api(req, res, url) {
  const b = await readBody(req); const method = req.method;
  if (url === '/api/health' && method === 'GET') return json(res,200,{ok:true,rooms:rooms.size});
  if (url === '/api/auth/register' && method === 'POST') {
    const u=clean(b.username), pw=String(b.password||'');
    if(u.length<3) throw new Error('usernameMin'); if(pw.length<6) throw new Error('passwordMin'); if(db.users[u]) throw new Error('taken');
    const salt=crypto.randomBytes(16).toString('hex'); db.users[u]={salt,passwordHash:hashPassword(pw,salt),friends:[]}; const token=tokenFor(u); save(); return json(res,201,{token,user:publicUser(u)});
  }
  if (url === '/api/auth/login' && method === 'POST') {
    const u=clean(b.username), user=db.users[u]; if(!user || hashPassword(b.password||'',user.salt)!==user.passwordHash) throw new Error('badLogin');
    return json(res,200,{token:tokenFor(u),user:publicUser(u)});
  }
  if (url === '/api/auth/me' && method === 'GET') { const u=auth(req); return json(res,200,{user:publicUser(u)}); }
  if (url === '/api/friends' && method === 'GET') { const u=auth(req); return json(res,200,{friends:(db.users[u].friends||[]).map(publicUser),invites:db.invites.filter(i=>i.to===u)}); }
  if (url === '/api/friends/add' && method === 'POST') {
    const u=auth(req), v=clean(b.username); if(!db.users[v]) throw new Error('notFound'); if(v===u) throw new Error('self');
    for(const x of [u,v]) db.users[x].friends ||= []; if(!db.users[u].friends.includes(v)) db.users[u].friends.push(v); if(!db.users[v].friends.includes(u)) db.users[v].friends.push(u); save(); return json(res,200,{friends:db.users[u].friends.map(publicUser)});
  }
  if (url === '/api/invite' && method === 'POST') {
    const u=auth(req), v=clean(b.to), code=String(b.code||'').toUpperCase(); if(!db.users[v]) throw new Error('notFound'); if(!(db.users[u].friends||[]).includes(v)) throw new Error('notFriend'); getRoom(code);
    const inv={id:crypto.randomBytes(9).toString('hex'),from:u,to:v,code,created:now()}; db.invites=db.invites.filter(i=>!(i.to===v&&i.from===u)); db.invites.push(inv); save(); return json(res,200,{ok:true,invite:inv});
  }
  if (url === '/api/invites/accept' && method === 'POST') {
    const u=auth(req), i=db.invites.find(x=>x.id===b.id&&x.to===u); if(!i) throw new Error('noInvite'); getRoom(i.code); db.invites=db.invites.filter(x=>x.id!==i.id); save(); return json(res,200,{code:i.code});
  }
  if (url === '/api/room' && method === 'POST') {
    const act=b.act, pid=String(b.pid||'').slice(0,40); if(!pid) throw new Error('badPlayer'); const name=String(b.name||'Mehmon').slice(0,12);
    if(act==='create') {
      const code=makeCode(), room={code,host:pid,base:b.base||{},en:b.en||{},world:{done:{},open:{},power:false,read:false,win:false},players:new Map(),chat:[],signals:[],nextChat:1,nextSig:1};
      room.players.set(pid,{pid,name,x:4.6,y:3.2,p:-1.57,fl:1,hid:0,sp:0,ord:1,last:now()}); rooms.set(code,room); return json(res,201,roomPublic(room));
    }
    if(act!=='sync') throw new Error('badAction'); const room=getRoom(b.code); touchRoom(room); if(!rooms.has(room.code)) throw new Error('noRoom');
    if(!room.players.has(pid) && room.players.size>=4) throw new Error('roomFull');
    if(!room.players.has(pid)) room.players.set(pid,{pid,ord:room.players.size+1});
    const p=room.players.get(pid); Object.assign(p,{name,x:Number.isFinite(+b.x)?Math.max(0,Math.min(100,+b.x)):p.x,y:Number.isFinite(+b.y)?Math.max(0,Math.min(100,+b.y)):p.y,p:Number.isFinite(+b.p)?+b.p:p.p,fl:!!b.fl,hid:!!b.hid,sp:!!b.sp,last:now()});
    if(b.base && pid===room.host) room.base=b.base;
    if(b.en && pid===room.host) room.en=b.en;
    if(b.w) { for(const k of ['done','open']) if(b.w[k]) { room.world[k] ||= {}; for(const key of Object.keys(b.w[k])) if(b.w[k][key]) room.world[k][key]=true; } for(const k of ['power','read','win']) if(b.w[k]) room.world[k]=true; }
    if(typeof b.msg==='string' && b.msg.trim()) room.chat.push({i:room.nextChat++,n:name,t:b.msg.trim().slice(0,160)});
    if(b.sig && typeof b.sig==='object' && b.sig.to && b.sig.k && typeof b.sig.d==='string') { room.signals.push({i:room.nextSig++,from:pid,to:String(b.sig.to).slice(0,40),k:String(b.sig.k).slice(0,10),d:b.sig.d.slice(0,9000)}); if(room.signals.length>300) room.signals=room.signals.slice(-200); }
    const sr=Number(b.sr)||0, sig=room.signals.filter(s=>s.to===pid&&s.i>sr).slice(-50);
    const out=roomPublic(room); out.sig=sig; return json(res,200,out);
  }
  throw Object.assign(new Error('notFound'),{status:404});
}
const server=http.createServer(async(req,res)=>{
  try {
    const u=new URL(req.url,'http://localhost');
    if(u.pathname.startsWith('/api/')) return await api(req,res,u.pathname);
    if(req.method!=='GET' && req.method!=='HEAD') return json(res,405,{e:'methodNotAllowed'});
    let file=u.pathname==='/'?path.join(ROOT,'index.html'):path.resolve(ROOT,'.'+decodeURIComponent(u.pathname));
    if(!file.startsWith(ROOT+path.sep) && file!==path.join(ROOT,'index.html')) return json(res,403,{e:'forbidden'});
    let stat; try { stat=fs.statSync(file); if(stat.isDirectory()) file=path.join(file,'index.html'); stat=fs.statSync(file); } catch { return json(res,404,{e:'notFound'}); }
    const ext=path.extname(file); const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg'};
    res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':ext==='.html'?'no-cache':'public, max-age=3600'});
    if(req.method==='HEAD') return res.end(); fs.createReadStream(file).pipe(res);
  } catch(err) { if(!res.headersSent) fail(res,err); else res.destroy(); }
});
server.listen(PORT,HOST,()=>console.log(`Qorong'ulik server: http://${HOST}:${PORT}`));
