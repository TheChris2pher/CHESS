// Chess server for Fun Games With Friends (chess.chris2pr.com).
// Serves the game and runs online play: friend rooms with a code, quick match with a random player.
// No dependencies: node server.js
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const C = require('./engine');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png' };
const STATIC = new Map();
for (const f of ['index.html', 'engine.js', 'fgwf-ads.js', 'favicon.svg', 'LICENSE.txt', 'fonts/cinzel-700.woff2', 'fonts/inter-400.woff2', 'fonts/inter-600.woff2', 'fonts/OFL.txt']) {
  const p = path.join(__dirname, f);
  if (fs.existsSync(p)) STATIC.set('/' + f, { body: fs.readFileSync(p), type: TYPES[path.extname(f)] || 'application/octet-stream', long: f.startsWith('fonts/') });
}

const TCS = { '3+2': [180, 2], '5+0': [300, 0], '10+0': [600, 0], '15+10': [900, 10], 'none': [0, 0] };
const QUICK_TCS = ['3+2', '5+0', '10+0'];
const players = new Map();   // token -> player
const rooms = new Map();     // code -> room
const queue = new Map();     // time control -> waiting player
const ABANDON_MS = 60000;

function fail(msg, status = 400) { throw Object.assign(new Error(msg), { status }); }
const token = () => crypto.randomBytes(18).toString('hex');
function cleanName(v) {
  v = String(v || '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _.-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return v || 'Player';
}
function newCode() { let c; do { c = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join(''); } while (rooms.has(c)); return c; }
function newPlayer(name) { const p = { token: token(), name: cleanName(name), res: null, away: Date.now(), room: null, queued: null }; players.set(p.token, p); return p; }

function makeRoom(kind, tcKey) {
  if (rooms.size >= 3000) fail('The server is busy. Please try again in a minute.', 503);
  const [base, inc] = TCS[tcKey];
  const r = { code: newCode(), kind, tcKey, base: base * 1000, inc: inc * 1000, seats: { w: null, b: null }, game: new C.Game(),
    clock: { w: base * 1000, b: base * 1000 }, turnStart: Date.now(), status: 'waiting', result: null, draw: null, rematch: { w: false, b: false }, created: Date.now(), touched: Date.now() };
  rooms.set(r.code, r);
  return r;
}
const sideOf = (r, p) => r.seats.w === p ? 'w' : r.seats.b === p ? 'b' : null;
const clockOn = r => r.base > 0 && r.game.moves.length >= 2;

function start(r) {
  r.game = new C.Game(); r.clock = { w: r.base, b: r.base }; r.turnStart = Date.now();
  r.status = 'playing'; r.result = null; r.draw = null; r.rematch = { w: false, b: false };
}
function finish(r, winner, reason) {
  if (r.status !== 'playing') return;
  if (clockOn(r)) { const t = r.game.cur().turn; r.clock[t] = Math.max(0, r.clock[t] - (Date.now() - r.turnStart)); }
  r.status = 'over'; r.result = { winner, reason }; r.draw = null; r.turnStart = Date.now();
}

function view(r, p) {
  const you = sideOf(r, p), now = Date.now();
  const away = s => !!(r.seats[s] && !r.seats[s].res);
  return { t: 'state', code: r.code, kind: r.kind, tc: r.tcKey, you, status: r.status, result: r.result,
    names: { w: r.seats.w ? r.seats.w.name : null, b: r.seats.b ? r.seats.b.name : null },
    moves: r.game.uciList(), clock: r.clock, running: r.status === 'playing' && clockOn(r), turnStart: r.turnStart, now,
    draw: r.draw, rematch: r.rematch, away: { w: away('w'), b: away('b') } };
}
function send(p, data) {
  if (p.res && !p.res.destroyed) { try { p.res.write('data: ' + JSON.stringify(data) + '\n\n'); } catch (e) {} }
}
function broadcast(r) { r.touched = Date.now(); for (const s of ['w', 'b']) if (r.seats[s]) send(r.seats[s], view(r, r.seats[s])); }
function sendSelf(p) {
  if (p.room) send(p, view(p.room, p));
  else if (p.queued) send(p, { t: 'queue', tc: p.queued, since: p.queuedAt, now: Date.now() });
  else send(p, { t: 'idle' });
}

function leaveQueue(p) { if (p.queued && queue.get(p.queued) === p) queue.delete(p.queued); p.queued = null; }
function leaveRoom(p) {
  const r = p.room; if (!r) return;
  const s = sideOf(r, p);
  if (r.status === 'playing') finish(r, C.opp(s), (p.name || 'A player') + ' left the game');
  r.seats[s] = null; p.room = null;
  if (!r.seats.w && !r.seats.b) rooms.delete(r.code);
  else { if (r.status === 'waiting' || r.status === 'over') r.rematch = { w: false, b: false }; broadcast(r); }
}
function dropPlayer(p) { leaveQueue(p); leaveRoom(p); players.delete(p.token); }

const routes = {
  create(b) {
    const tc = TCS[b.tc] ? b.tc : '10+0';
    const p = newPlayer(b.name), r = makeRoom('friend', tc);
    const side = b.color === 'w' || b.color === 'b' ? b.color : (crypto.randomInt(2) ? 'w' : 'b');
    r.seats[side] = p; p.room = r;
    return { token: p.token, code: r.code };
  },
  join(b) {
    const r = rooms.get(String(b.code || '').trim().toUpperCase());
    if (!r || r.kind !== 'friend') fail('Room not found. Check the code with your friend.', 404);
    if (r.seats.w && r.seats.b) fail('This room already has two players.');
    const p = newPlayer(b.name), side = r.seats.w ? 'b' : 'w';
    r.seats[side] = p; p.room = r; start(r); broadcast(r);
    return { token: p.token, code: r.code };
  },
  quick(b) {
    const tc = QUICK_TCS.includes(b.tc) ? b.tc : '5+0';
    const p = newPlayer(b.name);
    const other = queue.get(tc);
    if (other && players.has(other.token) && (other.res || Date.now() - other.queuedAt < 10000)) {
      queue.delete(tc); other.queued = null;
      const r = makeRoom('random', tc), flip = crypto.randomInt(2);
      r.seats.w = flip ? p : other; r.seats.b = flip ? other : p; p.room = other.room = r;
      start(r); broadcast(r);
    } else {
      if (other) dropPlayer(other);
      p.queued = tc; p.queuedAt = Date.now(); queue.set(tc, p);
    }
    return { token: p.token };
  },
  move(b, p) {
    const r = p.room; if (!r || r.status !== 'playing') fail('The game is not running.');
    const s = sideOf(r, p), g = r.game;
    if (g.cur().turn !== s) fail('It is not your turn.');
    if (Number(b.ply) !== g.moves.length) fail('Out of sync, reloading the position.', 409);
    const m = g.find(b.uci); if (!m) fail('That move is not legal.', 409);
    const now = Date.now();
    if (clockOn(r)) {
      r.clock[s] -= now - r.turnStart;
      if (r.clock[s] <= 0) { r.clock[s] = 0; timeUp(r, s); broadcast(r); return { ok: true }; }
      r.clock[s] += r.inc;
    }
    g.play(m); r.turnStart = now;
    if (r.draw && r.draw !== s) r.draw = null;  // moving declines the opponent's offer
    if (g.end) finish(r, g.end.winner, g.end.reason);
    broadcast(r); return { ok: true };
  },
  resign(b, p) { const r = p.room; if (!r || r.status !== 'playing') fail('The game is not running.'); const s = sideOf(r, p); finish(r, C.opp(s), (s === 'w' ? 'White' : 'Black') + ' resigned'); broadcast(r); return { ok: true }; },
  draw(b, p) {
    const r = p.room; if (!r || r.status !== 'playing') fail('The game is not running.');
    const s = sideOf(r, p);
    if (b.action === 'offer') { if (r.game.moves.length < 2) fail('Make a move first.'); if (!r.draw) r.draw = s; }
    else if (b.action === 'accept') { if (r.draw && r.draw !== s) finish(r, null, 'Draw agreed'); }
    else if (b.action === 'decline') { if (r.draw && r.draw !== s) r.draw = null; }
    broadcast(r); return { ok: true };
  },
  rematch(b, p) {
    const r = p.room; if (!r || r.status !== 'over') fail('The game is still running.');
    const s = sideOf(r, p); r.rematch[s] = true;
    if (r.seats.w && r.seats.b && r.rematch.w && r.rematch.b) { const w = r.seats.w; r.seats.w = r.seats.b; r.seats.b = w; start(r); }
    broadcast(r); return { ok: true };
  },
  leave(b, p) { dropPlayer(p); return { ok: true }; }
};

function timeUp(r, s) {
  const o = C.opp(s);
  if (C.canMate(r.game.cur().b, o)) finish(r, o, (s === 'w' ? 'White' : 'Black') + ' ran out of time');
  else finish(r, null, 'Time out, but no mating material');
}

function readBody(req) {
  return new Promise((ok, no) => {
    let d = ''; req.setEncoding('utf8');
    req.on('data', c => { d += c; if (d.length > 4096) { no(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { ok(d ? JSON.parse(d) : {}); } catch (e) { no(Object.assign(new Error('Bad request'), { status: 400 })); } });
  });
}
function json(res, status, obj) { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  let pth = url.pathname === '/' ? '/index.html' : url.pathname;
  const f = STATIC.get(pth);
  if (f && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': f.type, 'Cache-Control': f.long ? 'public, max-age=31536000, immutable' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
    return res.end(f.body);
  }
  if (pth === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (pth === '/api/events' && req.method === 'GET') {
    const p = players.get(url.searchParams.get('token') || '');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    if (!p) { res.write('data: {"t":"gone"}\n\n'); return res.end(); }
    if (p.res && p.res !== res) { try { p.res.end(); } catch (e) {} }
    p.res = res; p.away = 0;
    res.write('retry: 2000\n\n'); sendSelf(p);
    if (p.room) broadcast(p.room);
    req.on('close', () => { if (p.res === res) { p.res = null; p.away = Date.now(); if (p.room) broadcast(p.room); } });
    return;
  }
  const m = /^\/api\/(\w+)$/.exec(pth);
  if (m && req.method === 'POST' && routes[m[1]]) {
    try {
      const b = await readBody(req);
      let p = null;
      if (!['create', 'join', 'quick'].includes(m[1])) { p = players.get(String(b.token || '')); if (!p) fail('Your session has ended. Start a new game.', 410); }
      return json(res, 200, routes[m[1]](b, p));
    } catch (e) { return json(res, e.status || 500, { error: e.status ? e.message : 'Server error' }); }
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
});
server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Chess server on port ' + (process.env.PORT || 3000)));

// clocks, abandoned games and cleanup
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.status === 'playing') {
      const t = r.game.cur().turn;
      if (clockOn(r) && r.clock[t] - (now - r.turnStart) <= 0) { r.clock[t] = 0; timeUp(r, t); broadcast(r); continue; }
      const firstMoveLimit = r.kind === 'random' ? 30000 : 120000;
      if (r.game.moves.length < 2 && now - r.turnStart > firstMoveLimit) { finish(r, null, 'Game aborted: no first move'); broadcast(r); continue; }
      for (const s of ['w', 'b']) {
        const p = r.seats[s];
        if (p && !p.res && p.away && now - p.away > ABANDON_MS) { finish(r, C.opp(s), p.name + ' left the game'); broadcast(r); break; }
      }
    }
    const people = ['w', 'b'].map(s => r.seats[s]).filter(Boolean);
    const allAway = people.every(p => !p.res && now - p.away > 120000);
    if (!people.length || allAway || now - r.touched > 3 * 3600000) { for (const p of people) players.delete(p.token); rooms.delete(r.code); }
  }
  for (const [tc, p] of queue) if (!p.res && now - p.away > 10000) dropPlayer(p);
  for (const p of players.values()) if (!p.room && !p.queued && !p.res && now - p.away > 300000) players.delete(p.token);
}, 500);
// keep the event streams open through proxies
setInterval(() => { for (const p of players.values()) if (p.res) { try { p.res.write(': ping\n\n'); } catch (e) {} } }, 20000);
