// npm test: checks the rules (perft) and plays online games against a local server.
'use strict';
const assert = require('node:assert'), http = require('node:http'), { spawn } = require('node:child_process');
const C = require('./engine');

function perft(s, d) { if (!d) return 1; let n = 0; for (const m of C.legal(s)) n += perft(C.make(s, m), d - 1); return n; }
function fen(f) { const [p, t, c, e] = f.split(' '); const b = []; for (const ch of p.replace(/\//g, '')) if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) b.push(''); else b.push(ch); const cc = { K: 0, Q: 0, k: 0, q: 0 }; for (const x of c) if (x in cc) cc[x] = 1; return { b, turn: t, c: cc, ep: e === '-' ? -1 : (8 - (+e[1])) * 8 + 'abcdefgh'.indexOf(e[0]), h: 0, n: 1 }; }
assert.strictEqual(perft(C.init(), 4), 197281);
assert.strictEqual(perft(fen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -'), 3), 97862);
assert.strictEqual(perft(fen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'), 4), 43238);
console.log('rules ok');

const PORT = 3999;
const srv = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
const post = (route, body) => fetch(`http://127.0.0.1:${PORT}/api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async r => ({ status: r.status, ...(await r.json()) }));
function listen(token) {
  const c = { last: null, events: [], waiters: [] };
  c.req = http.get(`http://127.0.0.1:${PORT}/api/events?token=${token}`, res => {
    let buf = ''; res.setEncoding('utf8');
    res.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n\n')) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const line = chunk.split('\n').find(l => l.startsWith('data: ')); if (!line) continue; const ev = JSON.parse(line.slice(6)); c.last = ev; c.events.push(ev); c.waiters = c.waiters.filter(w => !w(ev)); } });
  });
  c.until = (pred, ms = 3000) => new Promise((ok, no) => { if (c.last && pred(c.last)) return ok(c.last); const t = setTimeout(() => no(new Error('timeout waiting for event; last=' + JSON.stringify(c.last))), ms); c.waiters.push(ev => { if (pred(ev)) { clearTimeout(t); ok(ev); return true; } return false; }); });
  c.close = () => c.req.destroy();
  return c;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => srv.stdout.once('data', r));
  // static files
  const page = await fetch(`http://127.0.0.1:${PORT}/`); assert.strictEqual(page.status, 200); assert.match(await page.text(), /<title>Chess<\/title>/);
  assert.strictEqual((await fetch(`http://127.0.0.1:${PORT}/engine.js`)).status, 200);
  assert.strictEqual((await fetch(`http://127.0.0.1:${PORT}/fonts/inter-400.woff2`)).status, 200);

  // friend room: create, join, play scholar's mate
  const a = await post('create', { name: 'Asha', tc: '10+0', color: 'w' }); assert.ok(a.token && /^[A-Z2-9]{6}$/.test(a.code));
  const ca = listen(a.token); await ca.until(e => e.t === 'state' && e.status === 'waiting');
  assert.strictEqual((await post('join', { name: 'Bikash', code: 'ZZZZZZ' })).status, 404);
  const b = await post('join', { name: 'Bikash<script>', code: a.code.toLowerCase() }); assert.ok(b.token);
  const cb = listen(b.token);
  let st = await cb.until(e => e.t === 'state' && e.status === 'playing');
  assert.strictEqual(st.you, 'b'); assert.strictEqual(st.names.w, 'Asha'); assert.strictEqual(st.names.b, 'Bikashscript');
  assert.strictEqual((await post('join', { name: 'C', code: a.code })).status, 400, 'third player refused');
  assert.strictEqual((await post('move', { token: b.token, uci: 'e7e5', ply: 0 })).status, 400, 'not your turn');
  assert.strictEqual((await post('move', { token: a.token, uci: 'e2e5', ply: 0 })).status, 409, 'illegal move');
  const seq = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
  for (let i = 0; i < seq.length; i++) {
    const r = await post('move', { token: i % 2 ? b.token : a.token, uci: seq[i], ply: i }); assert.strictEqual(r.status, 200, JSON.stringify(r));
  }
  st = await cb.until(e => e.status === 'over');
  assert.deepStrictEqual(st.result, { winner: 'w', reason: 'Checkmate' }); assert.strictEqual(st.moves.length, 7);
  assert.ok(st.clock.w < 600000 && st.clock.w > 590000, 'clock ran for white');
  // rematch swaps colours
  await post('rematch', { token: a.token }); await post('rematch', { token: b.token });
  st = await ca.until(e => e.status === 'playing' && e.moves.length === 0); assert.strictEqual(st.you, 'b');
  // draw offer and accept
  await post('move', { token: b.token, uci: 'g1f3', ply: 0 }); await post('move', { token: a.token, uci: 'g8f6', ply: 1 });
  await post('draw', { token: a.token, action: 'offer' });
  st = await cb.until(e => e.draw === 'b'); await post('draw', { token: b.token, action: 'accept' });
  st = await ca.until(e => e.status === 'over'); assert.deepStrictEqual(st.result, { winner: null, reason: 'Draw agreed' });
  // resign in a third game
  await post('rematch', { token: a.token }); await post('rematch', { token: b.token });
  await ca.until(e => e.status === 'playing' && e.moves.length === 0);
  await post('resign', { token: a.token }); st = await cb.until(e => e.status === 'over'); assert.strictEqual(st.result.winner, 'b');
  // leaving frees the seat
  await post('leave', { token: a.token }); st = await cb.until(e => e.names.w === null || e.names.b === null); assert.ok(st);
  ca.close(); cb.close();
  console.log('friend room ok');

  // quick match pairs two players with the same time control
  const q1 = await post('quick', { name: 'Q1', tc: '3+2' }); const l1 = listen(q1.token);
  await l1.until(e => e.t === 'queue');
  const qx = await post('quick', { name: 'QX', tc: '10+0' }); const lx = listen(qx.token); await lx.until(e => e.t === 'queue');
  const q2 = await post('quick', { name: 'Q2', tc: '3+2' }); const l2 = listen(q2.token);
  const s1 = await l1.until(e => e.t === 'state' && e.status === 'playing'), s2 = await l2.until(e => e.t === 'state' && e.status === 'playing');
  assert.strictEqual(s1.code, s2.code); assert.notStrictEqual(s1.you, s2.you); assert.strictEqual(s1.tc, '3+2');
  // disconnect handling: the opponent sees "offline"
  const white = s1.you === 'w' ? [q1, l1, l2] : [q2, l2, l1];
  white[1].close(); await white[2].until(e => e.away && e.away.w === true);
  const back = listen(white[0].token); await white[2].until(e => e.away && e.away.w === false); back.close(); white[2].close();
  lx.close();
  console.log('quick match ok');

  // unknown token
  assert.strictEqual((await post('move', { token: 'nope', uci: 'e2e4', ply: 0 })).status, 410);
  console.log('all tests passed');
  srv.kill(); process.exit(0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
