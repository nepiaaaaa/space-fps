// 対戦相手さがし。ゲーム全体で1つだけ動き、待っている人を組にして、部屋への入場券を配る。レートもここで持つ。
// 本人確認は、合言葉のハッシュで行う。合言葉は、ログインしていない人はブラウザーが作り、ログインした人には画面ごとにここで配る。
// 保存するもの: r:本人 → レート / a:会社と利用者番号のハッシュ → 本人 / u:本人 → つないだ会社、ゲーム内の名前、使用中の合言葉 / s:合言葉のハッシュ → 本人。IP アドレスは記録しない。
export const RULES = [ // 0 全員敵、1 1v1、2 2v2、3 3v3。rated: レート戦(CPU なし)
  { size: 0, need: 8, goal: 20, mins: 8, rated: true }, { size: 1, need: 2, goal: 10, mins: 5, rated: true },
  { size: 2, need: 4, goal: 20, mins: 8, rated: false }, { size: 3, need: 6, goal: 30, mins: 10, rated: false },
];
const FILL = 12000, STALE = 45000, TICK = 4000, START = 1000, CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const reach = ms => ms > 60000 ? Infinity : 100 + ms / 1000 * 12; // 許すレートの差。待つほど広げ、1分で制限なし
const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => CH[x % CH.length]).join('');
const hash = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('space-fps:' + s))), x => x.toString(16).padStart(2, '0')).join('').slice(0, 32);
const json = o => new Response(JSON.stringify(o));

// 待っている人 [{ k, r, t }] から、いま始める組を選ぶ
export function pick(mode, wait, now) {
  const R = RULES[mode], out = []; let l = [...wait].sort((a, b) => a.t - b.t); const take = g => { out.push(g); l = l.filter(x => !g.includes(x)); };
  if (!R.rated) { while (l.length >= R.need) take(l.slice(0, R.need)); if (l.length && now - l[0].t >= FILL) take([...l]); return out; } // そろわなければ、いる人だけで始めて CPU で埋める
  if (mode === 1) for (;;) { // レートがいちばん近い2人から
    let best = null, bd = Infinity; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const d = Math.abs(l[i].r - l[j].r); if (d < bd && d <= reach(now - l[i].t)) { bd = d; best = [l[i], l[j]]; } }
    if (!best) return out; take(best);
  }
  for (const a of [...l]) { // 全員敵: 長く待っている人を中心に、レートが近い順に集める
    if (!l.includes(a)) continue; const w = now - a.t, g = l.filter(x => Math.abs(x.r - a.r) <= reach(w)).sort((x, y) => Math.abs(x.r - a.r) - Math.abs(y.r - a.r)).slice(0, R.need);
    if (g.length >= R.need || (g.length >= 3 && w >= 15000) || (g.length >= 2 && w >= 30000)) take(g);
  }
  return out;
}
// 順位からレートの増減を出す。全員敵は、ほかの全員と1対1をしたものとして平均する。res: [{ r, g, s }](s: 撃破数、途中で抜けた人は -1)
export const elo = res => res.map((a, i) => {
  let d = 0; res.forEach((b, j) => { if (i !== j) d += (a.s > b.s ? 1 : a.s < b.s ? 0 : .5) - 1 / (1 + 10 ** ((b.r - a.r) / 400)); });
  return Math.max(100, Math.round(a.r + (a.g < 10 ? 40 : 24) * d / Math.max(1, res.length - 1)));
});

const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join(''), DEVICES = 10; // 同時にログインしておける画面の数
const BENCH = 600000; // 不正で外された人が、次に相手を探せるまで(ミリ秒)
export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.rooms = {}; this.busy = new Map(); this.bench = new Map(); /* 不正で外された人の、待ちの終わり */ this.sent = '';
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); ctx.blockConcurrencyWhile(async () => { this.rooms = (await ctx.storage.get('rooms')) || {}; });
  }
  all() { return this.ctx.getWebSockets().map(ws => [ws, ws.deserializeAttachment()]).filter(x => x[1]); }
  put(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) { /* 切れた相手 */ } }
  set(ws, a) { try { ws.serializeAttachment(a); } catch (e) { /* 切れた相手 */ } }
  async card(k) { return (await this.ctx.storage.get('r:' + k)) || { r: [START, START], g: [0, 0] }; }
  async who(key) { const h = await hash(key); return (await this.ctx.storage.get('s:' + h)) || h; } // 合言葉から本人を引く
  async login({ p, sub, key }) { // 会社の番号と本人を結びつけ、この画面の合言葉を配る
    const S = this.ctx.storage, a = 'a:' + await hash(`${p}:${sub}`), h = await hash(key), own = await S.get('s:' + h), known = await S.get(a); let k = known;
    if (!k) { const u = own && await S.get('u:' + own); k = u && !u.l[p] ? own /* ログイン中なら、別の会社を同じ本人に足す */ : !own && !(await S.get('u:' + h)) ? h /* 初めてなら、今までのレートを引き継ぐ */ : hex(16); }
    const u = (await S.get('u:' + k)) || { l: {}, s: [], name: '' }, tok = hex(16), th = await hash(tok); if (own) await this.out(own, h, own === k ? u : null);
    u.l[p] = a; u.s.push(th); while (u.s.length > DEVICES) await S.delete('s:' + u.s.shift());
    await S.put({ [a]: k, ['u:' + k]: u, ['s:' + th]: k }); return { key: tok };
  }
  async out(k, h, u) { const S = this.ctx.storage, w = u || await S.get('u:' + k); await S.delete('s:' + h); if (w) { w.s = w.s.filter(x => x !== h); if (!u) await S.put('u:' + k, w); } }
  async account(op, d) {
    const S = this.ctx.storage, h = await hash(d.key), k = await S.get('s:' + h), u = k && await S.get('u:' + k); if (!u) return { on: false };
    if (op === 'who') { if (d.name && d.name !== u.name) { u.name = d.name; await S.put('u:' + k, u); } return { on: true, by: Object.keys(u.l), name: u.name }; }
    if (op === 'logout') { await this.out(k, h); return { on: false }; }
    if (op === 'erase') { await S.delete([...Object.values(u.l), ...u.s.map(x => 's:' + x), 'u:' + k, 'r:' + k]); return { on: false, erased: true }; } // つないだ会社の番号、名前、レートをすべて消す
  }
  counts() { const w = [0, 0, 0, 0], p = [0, 0, 0, 0]; for (const [, a] of this.all()) if (a.m >= 0) w[a.m]++; for (const c in this.rooms) p[this.rooms[c].m] += this.rooms[c].n; return { w, p }; }
  tell(only) { const c = this.counts(), s = JSON.stringify(c); if (only) return this.put(only, [['_n', c]]); if (s === this.sent) return; this.sent = s; for (const [ws] of this.all()) this.put(ws, [['_n', c]]); }
  save() { const now = Date.now(); for (const c in this.rooms) if (now - this.rooms[c].at > (RULES[this.rooms[c].m].mins + 2) * 60000) delete this.rooms[c]; return this.ctx.storage.put('rooms', this.rooms); }

  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/count') { const d = await req.json(), r = this.rooms[d.code]; if (r) { if (d.over || d.n < 1) delete this.rooms[d.code]; else { r.n = d.n; } await this.save(); this.tell(); if (this.rooms[d.code]) await this.match(); } return json(0); } // 部屋からの知らせ(外からは届かない)
    if (u.pathname === '/bench') { const now = Date.now(); for (const [k, t] of this.bench) if (t < now) this.bench.delete(k); this.bench.set((await req.json()).k, now + BENCH); return json(0); }
    if (u.pathname === '/result') { const d = await req.json(), m = d.mode; const c = []; for (const x of d.res) c.push(await this.card(x.k)); const to = elo(d.res.map((x, i) => ({ r: c[i].r[m], g: c[i].g[m], s: x.s }))), out = d.res.map((x, i) => [c[i].r[m], to[i]]); for (let i = 0; i < c.length; i++) { c[i].r[m] = to[i]; c[i].g[m]++; await this.ctx.storage.put('r:' + d.res[i].k, c[i]); } return json(out); }
    if (u.pathname === '/login') return json(await this.ctx.blockConcurrencyWhile(async () => this.login(await req.json()))); // ログイン(auth.js から。外からは届かない)
    if (u.pathname === '/who' || u.pathname === '/logout' || u.pathname === '/erase') return json(await this.account(u.pathname.slice(1), await req.json()));
    const [client, ws] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(ws);
    if (u.searchParams.get('v') !== this.env.VER) { this.put(ws, [['_old']]); ws.close(1000, 'old'); }
    else if (this.all().length > 500) ws.close(1000, 'full');
    else { this.set(ws, { m: -1, s: Date.now() }); this.tell(ws); }
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, data) {
    const now = Date.now(), b = this.busy.get(ws) || { t: now, n: 0 }; if (now - b.t > 10000) { b.t = now; b.n = 0; } this.busy.set(ws, b); if (++b.n > 30 || typeof data !== 'string' || data.length > 500) { this.gone(ws); try { ws.close(1000, 'rate'); } catch (e) { /* もう切れている */ } return; }
    let q; try { q = JSON.parse(data); } catch (e) { return; } if (!Array.isArray(q) || !ws.deserializeAttachment()) return; const [op, d] = q;
    if (op === 'x') { this.set(ws, { ...ws.deserializeAttachment(), m: -1, s: now }); this.tell(); return; }
    if ((op !== 'q' && op !== 'me') || !/^[a-f0-9]{32}$/.test(d?.key)) return; const k = await this.who(d.key), c = await this.card(k); if (!ws.deserializeAttachment()) return;
    this.put(ws, [['_me', c]]); if (op === 'me' || !(Number.isInteger(d.mode) && RULES[d.mode])) return;
    const till = this.bench.get(k); if (till > now) { this.put(ws, [['_bench', Math.ceil((till - now) / 60000)]]); return; }
    for (const [o, a] of this.all()) if (o !== ws && a.k === k && a.m >= 0) { this.set(o, { ...a, m: -1 }); this.put(o, [['_dup']]); } // 同じ人が2つの画面で待つのを防ぐ
    this.set(ws, { m: d.mode, k, r: RULES[d.mode].rated ? c.r[d.mode] : 0, t: now, s: now }); await this.match(); this.tell();
  }
  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { this.busy.delete(ws); this.set(ws, null); this.tell(); }
  async alarm() { await this.match(); this.tell(); }

  async match() {
    const now = Date.now(), jobs = []; let again = false;
    for (const [ws, a] of this.all()) { const p = this.ctx.getWebSocketAutoResponseTimestamp(ws); if (now - Math.max(a.s || 0, p ? p.getTime() : 0) > STALE) { this.set(ws, null); try { ws.close(1000, 'stale'); } catch (e) { /* もう切れている */ } } }
    for (let m = 0; m < 4; m++) {
      const R = RULES[m]; let wait = this.all().filter(x => x[1].m === m).map(([ws, a]) => ({ ws, ...a })); if (!wait.length) continue;
      const go = (code, g) => { for (const x of g) this.set(x.ws, { m: -1, k: x.k, s: now }); jobs.push(this.seat(code, m, g)); }; // 先に列から外してから部屋を用意する
      if (!R.rated) for (const c in this.rooms) { const r = this.rooms[c]; if (r.m !== m || r.n >= R.need || now - r.at > (R.mins - 2) * 60000) continue; const g = wait.sort((a, b) => a.t - b.t).slice(0, R.need - r.n); if (g.length) { r.n += g.length; wait = wait.filter(x => !g.includes(x)); go(c, g); } } // CPU が入っている試合に途中から入る
      for (const g of pick(m, wait, now)) { const c = rnd(6); this.rooms[c] = { m, n: g.length, at: now }; wait = wait.filter(x => !g.includes(x)); go(c, g); }
      if (wait.length > (R.rated ? 1 : 0)) again = true;
    }
    if (jobs.length) { await Promise.all(jobs); await this.save(); }
    if (again) await this.ctx.storage.setAlarm(now + TICK);
  }
  async seat(code, m, g) {
    const seats = g.map(x => ({ tok: rnd(20), k: x.k, r: x.r }));
    try { await (await this.env.ROOMS.get(this.env.ROOMS.idFromName(code)).fetch('https://room/setup', { method: 'POST', body: JSON.stringify({ code, mode: m, seats }) })).text(); }
    catch (e) { delete this.rooms[code]; for (const x of g) { this.set(x.ws, { m, k: x.k, r: x.r, t: x.t, s: x.s }); } return; } // 用意できなければ列に戻す
    g.forEach((x, i) => this.put(x.ws, [['_match', { code, tok: seats[i].tok, mode: m }]]));
  }
}
