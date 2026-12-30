// 宇宙FPS の対戦の中継サーバー(Cloudflare Workers + Durable Objects、無料プラン用)
// 部屋ごとに Room が1つ動き、届いた内容をほかの参加者へ回す。参加者の IP アドレスは誰にも送らず、記録もしない。
const MAX = 8, SIZE = 16384, RATE = 90, STALE = 45000; // 最大人数、1通の大きさ、1秒の通数、応答がない人を外すまで(ミリ秒)
const okOrigin = (o, env, host) => o === 'https://' + host || o === 'null' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '') || (env.ALLOWED || '').split(',').includes(o);

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = /^\/room\/([A-Z0-9]{6})$/.exec(u.pathname);
    if (!m) return new Response('space-fps relay', { status: u.pathname === '/' ? 200 : 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 });
    if (!okOrigin(req.headers.get('Origin'), env, u.host)) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};

export class Room {
  constructor(ctx) {
    this.ctx = ctx; this.map = null; this.seen = new Map(); this.rate = new Map(); this.checked = 0;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // 待っているだけの部屋は眠らせて、無料枠を使わない
  }
  // 眠りから覚めたあとも、番号は接続に付けた情報から戻せる
  peers() { if (!this.map) { this.map = new Map(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a && a.id) this.map.set(a.id, ws); } } return this.map; }
  put(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) { /* 切れた相手 */ } }
  async fetch(req) {
    const make = new URL(req.url).searchParams.get('new') === '1', peers = this.peers(); this.sweep(true);
    const [client, ws] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(ws);
    const no = make ? (peers.size ? '_taken' : '') : !peers.has(1) ? '_none' : peers.size >= MAX ? '_full' : '';
    if (no) { this.put(ws, [[no]]); ws.close(1000, no); }
    else { let id = 1; while (peers.has(id)) id++; ws.serializeAttachment({ id }); peers.set(id, ws); this.seen.set(id, Date.now()); this.put(ws, [['_id', id]]); }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment(), id = a && a.id, peers = this.peers(), now = Date.now(); if (!id || peers.get(id) !== ws) return;
    if (typeof data !== 'string' || data.length > SIZE) return this.drop(id);
    const r = this.rate.get(id) || { t: now, n: 0 }; if (now - r.t > 1000) { r.t = now; r.n = 0; } r.n++; this.rate.set(id, r); if (r.n > RATE) return this.drop(id);
    this.seen.set(id, now); if (now - this.checked > 10000) this.sweep(false);
    let list; try { list = JSON.parse(data); } catch (e) { return; } if (!Array.isArray(list)) return;
    const out = new Map(); // 相手ごとにまとめて1通で送る
    for (const m of list.slice(0, 64)) {
      if (!Array.isArray(m) || typeof m[0] !== 'string' || m[0].length > 12 || m[0][0] === '_') continue;
      const to = m[2] | 0, as = m[3] | 0, f = id === 1 && as >= 100 && as < 200 ? as : id, x = [m[0], m[1], f, to]; // 送り主は接続から決め、なりすましを防ぐ。CPU の番号は部屋の主だけが使える
      const dst = to >= 100 ? [1] : to ? [to] : [...peers.keys()];
      for (const d of dst) if (d !== id && peers.has(d)) { if (!out.has(d)) out.set(d, []); out.get(d).push(x); }
    }
    for (const [d, l] of out) this.put(peers.get(d), l);
  }
  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const a = ws.deserializeAttachment(); if (a && a.id && this.peers().get(a.id) === ws) this.drop(a.id); }
  drop(id) {
    const peers = this.peers(), ws = peers.get(id); if (!ws) return; peers.delete(id); this.seen.delete(id); this.rate.delete(id);
    try { ws.close(1000, 'bye'); } catch (e) { /* もう切れている */ }
    if (id === 1) { for (const p of peers.values()) { this.put(p, [['_host']]); try { p.close(1000, 'host left'); } catch (e) { /* 同上 */ } } peers.clear(); this.seen.clear(); this.rate.clear(); }
    else for (const p of peers.values()) this.put(p, [['_left', id]]);
  }
  sweep() { // 回線が黙って切れた人を外す
    const now = Date.now(); this.checked = now;
    for (const [id, ws] of [...this.peers()]) { const p = this.ctx.getWebSocketAutoResponseTimestamp(ws), t = Math.max(this.seen.get(id) || 0, p ? p.getTime() : 0); if (!t) this.seen.set(id, now); else if (now - t > STALE) this.drop(id); }
  }
}
