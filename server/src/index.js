// 宇宙FPS の対戦の中継サーバー(Cloudflare Workers + Durable Objects、無料プラン用)
// 部屋ごとに Room が1つ動き、届いた内容をほかの参加者へ回す。参加者の IP アドレスは誰にも送らず、記録もしない。
import { Referee } from './referee.js';
import { Lobby, RULES } from './lobby.js';
import { auth } from './auth.js';
import { shop, testing } from './shop.js';
export { Lobby };
const VER = '3'; // 通信の決まりの版。古いページからの接続は断る
const MAX = 8, SIZE = 16384, RATE = 90, STALE = 45000; // 最大人数、1通の大きさ、1秒の通数、応答がない人を外すまで(ミリ秒)
const okOrigin = (o, env, host) => o === 'https://' + host || o === 'null' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '') || (env.ALLOWED || '').split(',').includes(o);

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = /^\/room\/([A-Z0-9]{6})$/.exec(u.pathname), lob = u.pathname === '/lobby';
    const ask = async (op, d) => (await env.LOBBY.get(env.LOBBY.idFromName('main')).fetch('https://lobby/' + op, { method: 'POST', body: JSON.stringify(d) })).json();
    if (u.pathname.startsWith('/auth/')) return auth(req, env, u, ask); if (u.pathname.startsWith('/shop/')) return shop(req, env, u, ask);
    if (!m && !lob) return new Response('space-fps relay', { status: u.pathname === '/' ? 200 : 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    if (!okOrigin(req.headers.get('Origin'), env, u.host)) return new Response('Forbidden', { status: 403 });
    return lob ? env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(req) : env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.mt = null; this.past = new Set(); this.ks = new Map(); // mt: 相手さがしで作られた部屋の内容、past: 抜けた人の番号
    this.map = null; this.hid = 1; this.seen = new Map(); this.rate = new Map(); this.checked = 0; this.boot();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // 待っているだけの部屋は眠らせて、無料枠を使わない
    ctx.blockConcurrencyWhile(async () => { this.mt = (await ctx.storage.get('mt')) || null; this.rule(); });
  }
  // 送り主・相手ごとの結果は審判が決める。to が 0 なら全員、100 以上(CPU)なら部屋の主へ
  boot() { this.out = null; this.ref = new Referee((to, k, d, f) => { for (const id of to >= 100 ? [this.hid] : to ? [to] : this.peers().keys()) this.add(id, [k, d, f, to]); }, id => this.cheat(id), l => this.over(l)); this.ref.host = this.hid; this.rule(); }
  rule() { const r = this.mt && RULES[this.mt.mode]; this.ref.rule = r || null; this.ref.ids = () => [...this.peers().keys()]; }
  add(id, x) { if (!this.peers().has(id)) return; const o = this.out ||= new Map(); if (!o.has(id)) o.set(id, []); o.get(id).push(x); }
  flush() { const o = this.out; this.out = null; if (o) for (const [id, l] of o) { const ws = this.peers().get(id); if (ws) this.put(ws, l); } }
  eject(id, why) { const ws = this.peers().get(id); if (ws) { this.put(ws, [[why]]); this.drop(id); } }
  cheat(id) { // 不正と判断した人を外し、ほかの人に知らせる。相手さがしの部屋なら、しばらく相手さがしも止める
    const k = this.ks.get(id); if (this.mt && k) this.ctx.waitUntil(this.lobby('bench', { k }).catch(() => {})); for (const q of this.peers().keys()) if (q !== id) this.add(q, ['caught', id, this.hid, 0]); this.eject(id, '_cheat');
  }
  locked() { const a = this.peers().get(this.hid)?.deserializeAttachment(); return !!(a && a.lock); } // 入室を止めているか。部屋の主の接続に付けておく
  // 眠りから覚めたあとも、番号は接続に付けた情報から戻せる
  peers() { if (!this.map) { this.map = new Map(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.id) { this.map.set(a.id, ws); if (a.h) this.hid = a.id; } } this.ref.host = this.hid; } return this.map; }
  put(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) { /* 切れた相手 */ } }
  async fetch(req) {
    const u = new URL(req.url), q = u.searchParams; if (u.pathname === '/setup') { await this.setup(await req.json()); return new Response('ok'); } // 相手さがしからの準備(外からは届かない)
    const tok = q.get('t'), seat = this.mt && this.mt.seats.find(s => s.tok === tok && !s.used), make = q.get('new') === '1', peers = this.peers(); this.sweep(true);
    const [client, ws] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(ws);
    const no = q.get('v') !== VER ? '_old' : this.mt || tok ? (make ? '_taken' : seat && peers.size < MAX && !(this.ref.m && this.ref.m.over) ? '' : '_none') : make ? (peers.size ? '_taken' : '') : !peers.size ? '_none' : peers.size >= MAX ? '_full' : this.locked() ? '_lock' : '';
    if (no) { this.put(ws, [[no]]); ws.close(1000, no); }
    else { if (make) this.boot(); const first = !peers.size; let id = first ? 1 : 2; while (peers.has(id) || this.past.has(id)) id++; if (first) this.ref.host = this.hid = id; ws.serializeAttachment({ id, h: first, k: seat ? seat.k : undefined }); if (seat) { seat.used = true; this.ctx.waitUntil(this.ctx.storage.put('mt', this.mt)); } peers.set(id, ws); this.seen.set(id, Date.now()); this.ks.set(id, seat && seat.k); this.put(ws, [...(seat ? [['_info', { ...RULES[this.mt.mode], mode: this.mt.mode, n: this.mt.seats.length, rates: this.mt.seats.map(s => s.r) }]] : []), ['_id', id], ...(this.hid === 1 ? [] : [['_boss', [this.hid, this.locked()]]])]); }
    return new Response(null, { status: 101, webSocket: client });
  }
  async setup(d) { // 組が決まったとき。試合中の空き枠への追加もここ
    if (this.mt && this.mt.code === d.code) this.mt.seats.push(...d.seats); else { this.mt = { code: d.code, mode: d.mode, seats: d.seats }; this.past.clear(); this.ks = new Map(); this.boot(); }
    await this.ctx.storage.put('mt', this.mt); await this.ctx.storage.setAlarm(Date.now() + 1500000);
  }
  async alarm() { if (this.mt && !this.peers().size) await this.wipe(); }
  async wipe() { this.mt = null; this.rule(); await this.ctx.storage.deleteAll(); }
  lobby(path, d) { return this.env.LOBBY.get(this.env.LOBBY.idFromName('main')).fetch('https://lobby/' + path, { method: 'POST', body: JSON.stringify(d) }); }
  count(over) { if (this.mt) this.ctx.waitUntil(this.lobby('count', { code: this.mt.code, n: this.peers().size, over }).catch(() => {})); }
  over(l) { // 試合が終わった。レート戦なら結果を記録して、本人に知らせる
    this.give(); if (!this.mt) return; const mt = this.mt, id2k = this.ks; this.count(true); if (!RULES[mt.mode].rated || !l || l.length < 2) return;
    const res = l.map(x => ({ id: x.id, k: id2k.get(x.id), s: x.s })).filter(x => x.k); if (res.length < 2) return;
    this.ctx.waitUntil((async () => { const r = await (await this.lobby('result', { mode: mt.mode, res })).json(); res.forEach((x, i) => { const p = this.peers().get(x.id), a = p && p.deserializeAttachment(); if (a && a.k === x.k) this.put(p, [['_rate', { mode: mt.mode, from: r[i][0], to: r[i][1] }]]); }); })().catch(e => console.log('rate', e)));
  }
  give() { // 試合の結果からバトルパスのXPを渡す。結果はサーバーが数えたもので、1分に満たない試合は数えない
    const m = this.ref.m, now = Date.now(), min = m ? (now - m.t0) / 60000 : 0; if (min < 1) return; const top = Math.max(...(m.size ? m.score : [...m.e.values()].map(e => e.k))), l = [];
    for (const [id, ws] of this.peers()) { const a = ws.deserializeAttachment(), e = m.e.get(id); if (!a?.u || !e || (m.size && e.t < 0)) continue; const win = m.size ? m.score[e.t] === top && m.score[0] !== m.score[1] : e.k === top && top > 0; l.push({ id, u: a.u, k: e.k, w: win, x: Math.round(Math.min(min, 10) * 30 + Math.min(e.k, 30) * 20 + (win ? 100 : 0)) }); }
    if (l.length) this.ctx.waitUntil((async () => { const r = await (await this.lobby('xp', { l })).json(); l.forEach((x, i) => { const p = this.peers().get(x.id), a = p?.deserializeAttachment(); if (a?.u === x.u) this.put(p, [['_xp', r[i]]]); }); })().catch(e => console.log('xp', e)));
  }
  look(ws, id, key) { // 装備を持ち主の記録から読み、部屋の全員に知らせる。持っていないスキンは使えない
    const t = Date.now(), first = !ws.deserializeAttachment().lo; if (!/^[a-f0-9]{32}$/.test(key) || t - (ws.looked || 0) < 800) return; ws.looked = t;
    this.ctx.waitUntil((async () => { const r = await (await this.lobby('look', { key, test: testing(this.env) })).json(); if (this.peers().get(id) !== ws) return; ws.serializeAttachment({ ...ws.deserializeAttachment(), u: r.u, lo: r.lo });
      for (const [q, w] of this.peers()) { if (q !== id) this.put(w, [['look', r.lo, id, 0]]); const lo = w.deserializeAttachment()?.lo; if (first && q !== id && lo) this.put(ws, [['look', lo, q, 0]]); } })().catch(e => console.log('look', e)));
  }
  webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment(), id = a && a.id, peers = this.peers(), now = Date.now(); if (!id || peers.get(id) !== ws) return;
    if (typeof data !== 'string' || data.length > SIZE) return this.drop(id);
    const r = this.rate.get(id) || { t: now, n: 0 }; if (now - r.t > 1000) { r.t = now; r.n = 0; } r.n++; this.rate.set(id, r); if (r.n > RATE) return this.drop(id);
    this.seen.set(id, now); if (now - this.checked > 10000) this.sweep(false);
    let list; try { list = JSON.parse(data); } catch (e) { return; } if (!Array.isArray(list)) return;
    for (const m of list.slice(0, 64)) {
      if (!Array.isArray(m) || typeof m[0] !== 'string' || m[0].length > 12 || m[0][0] === '_') continue;
      const to = m[0] === 'hello' || m[0] === 'team' ? this.hid : m[2] | 0, as = m[3] | 0, f = id === this.hid && as >= 100 && as < 200 ? as : id; // 送り主は接続から決め、なりすましを防ぐ。CPU の番号は部屋の主だけが使える
      if (as >= 100 && id !== this.hid) continue; // 引き継ぎの直後に届いた、前の主の CPU の動き
      if (this.mt && (m[0] === 'kick' || m[0] === 'lock')) continue; // 相手さがしの部屋では、部屋の主も人を外せない
      if (m[0] === 'look') { this.look(ws, id, m[1]); continue; }
      if (m[0] === 'away') { const x = ws.deserializeAttachment(); if (!!x.a !== !!m[1]) { ws.serializeAttachment({ ...x, a: !!m[1] }); this.elect(); } continue; } // 画面を裏に回した、戻した
      if (id === this.hid && m[0] === 'kick') { if (m[1] !== id && m[1] > 0 && m[1] < 100) { this.eject(m[1] | 0, '_kick'); this.lock(ws, true); } continue; }
      if (id === this.hid && m[0] === 'lock') { this.lock(ws, !!m[1]); continue; }
      const d = this.ref.check(m[0], m[1], f, to, now); if (d === null || !peers.has(id)) continue;
      for (const q of to >= 100 ? [this.hid] : to ? [to] : peers.keys()) if (q !== id) this.add(q, [m[0], d, f, to]);
    }
    this.flush();
  }
  lock(ws, on) { ws.serializeAttachment({ ...ws.deserializeAttachment(), lock: on }); }
  // 部屋の主(CPU の操作と時間の管理を受け持つ人)を決める。抜けたときと、試合中に画面を裏へ回したときは、ほかの人へ引き継ぐ
  elect(lock) {
    const l = [...this.peers()].map(([id, ws]) => ({ id, ws, a: ws.deserializeAttachment() })).sort((x, y) => x.id - y.id); if (!l.length) return; const old = l.find(x => x.id === this.hid), live = this.mt || (this.ref.m && !this.ref.m.over);
    const to = old && old.a.a && !live ? old : l.find(x => !x.a.a) || old || l[0]; if (to === old) return; if (lock === undefined) lock = !!(old && old.a.lock); if (old) old.ws.serializeAttachment({ ...old.a, h: false, lock: false });
    to.ws.serializeAttachment({ ...to.a, h: true, lock }); this.ref.host = this.hid = to.id; for (const x of l) this.put(x.ws, [['_boss', [to.id, lock]]]);
  }
  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const a = ws.deserializeAttachment(); if (a && a.id && this.peers().get(a.id) === ws) this.drop(a.id); }
  drop(id) {
    const peers = this.peers(), ws = peers.get(id); if (!ws) return; const lock = this.locked(); peers.delete(id); this.seen.delete(id); this.rate.delete(id); if (this.mt) this.past.add(id); if (id === this.hid) this.elect(lock); this.ref.left(id, Date.now());
    try { ws.close(1000, 'bye'); } catch (e) { /* もう切れている */ }
    for (const p of peers.values()) this.put(p, [['_left', id]]);
    this.flush(); if (!(this.ref.m && this.ref.m.over)) this.count(!peers.size); if (this.mt && !peers.size) this.ctx.waitUntil(this.wipe());
  }
  sweep() { // 回線が黙って切れた人を外す
    const now = Date.now(); this.checked = now;
    for (const [id, ws] of [...this.peers()]) { const p = this.ctx.getWebSocketAutoResponseTimestamp(ws), t = Math.max(this.seen.get(id) || 0, p ? p.getTime() : 0); if (!t) this.seen.set(id, now); else if (now - t > STALE) this.drop(id); }
  }
}
