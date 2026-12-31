// 対戦相手さがし。ゲーム全体で1つだけ動き、待っている人を組にして、部屋への入場券を配る。レートもここで持つ。
// 本人確認は、合言葉のハッシュで行う。合言葉は、ログインしていない人はブラウザーが作り、ログインした人には画面ごとにここで配る。
// 保存するもの: r:本人 → レート / a:会社と利用者番号のハッシュ → 本人 / u:本人 → つないだ会社、ゲーム内の名前、使用中の合言葉 / s:合言葉のハッシュ → 本人
// c:本人 → ゲームの設定(感度、キー、照準など) / top: ランキング(FFA、1v1 の上位。ログインしていて、載せない設定にしていない人だけ)
// i:本人 → 持ち物、装備、XP / o:注文番号 → 注文 / y:支払い番号 → 注文番号。IP アドレスは記録しない。
import './items.js';
const F = globalThis.FPSItems;
export const RULES = [ // 0 FFA、1 1v1、2 2v2、3 3v3。rated: レート戦(CPU なし)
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
  for (const a of [...l]) { // FFA: 長く待っている人を中心に、レートが近い順に集める
    if (!l.includes(a)) continue; const w = now - a.t, g = l.filter(x => Math.abs(x.r - a.r) <= reach(w)).sort((x, y) => Math.abs(x.r - a.r) - Math.abs(y.r - a.r)).slice(0, R.need);
    if (g.length >= R.need || (g.length >= 3 && w >= 15000) || (g.length >= 2 && w >= 30000)) take(g);
  }
  return out;
}
// 順位からレートの増減を出す。FFAは、ほかの全員と1対1をしたものとして平均する。res: [{ r, g, s }](s: 撃破数、途中で抜けた人は -1)
export const elo = res => res.map((a, i) => {
  let d = 0; res.forEach((b, j) => { if (i !== j) d += (a.s > b.s ? 1 : a.s < b.s ? 0 : .5) - 1 / (1 + 10 ** ((b.r - a.r) / 400)); });
  return Math.max(100, Math.round(a.r + (a.g < 10 ? 40 : 24) * d / Math.max(1, res.length - 1)));
});

const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join(''), DEVICES = 10; // 同時にログインしておける画面の数
const BOARD = { min: 3, keep: 200, show: 50 }; // ランキングに載るまでの試合数、覚えておく人数、見せる人数
const BENCH = 600000; // 不正で外された人が、次に相手を探せるまで(ミリ秒)
export class Lobby {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.rooms = {}; this.busy = new Map(); this.bench = new Map(); /* 不正で外された人の、待ちの終わり */ this.sent = ''; this.tries = new Map(); // ログインの回数。送り元ごとに数え、記録には残さない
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
    await S.put({ [a]: k, ['u:' + k]: u, ['s:' + th]: k }); await this.rank([k]); return { key: tok };
  }
  async out(k, h, u) { const S = this.ctx.storage, w = u || await S.get('u:' + k); await S.delete('s:' + h); if (w) { w.s = w.s.filter(x => x !== h); if (!u) await S.put('u:' + k, w); } }
  // ランキング。人を1人ずつ入れ替えて、変わったときだけ true を返す。保存は呼んだ側で1回にまとめる
  async tops() {
    if (this.top) return this.top; const S = this.ctx.storage, t = await S.get('top'); if (t) return this.top ||= t;
    const l = []; for (const [n, u] of await S.list({ prefix: 'u:' })) l.push([n.slice(2), u, await this.card(n.slice(2))]); /* はじめの1回だけ、今までのレートから作る */ if (this.top) return this.top;
    this.top = [[], []]; for (const x of l) this.place(...x); await S.put('top', this.top); return this.top;
  }
  place(k, u, c) {
    let ch = false; this.top.forEach((a, m) => { const l = a.filter(e => e.k !== k); if (u?.name && !u.hide && c.g[m] >= BOARD.min) l.push({ k, n: u.name, r: c.r[m], g: c.g[m] }); l.sort((x, y) => y.r - x.r || y.g - x.g); l.length = Math.min(l.length, BOARD.keep); if (JSON.stringify(l) !== JSON.stringify(a)) { this.top[m] = l; ch = true; } }); return ch;
  }
  async rank(ks) { // ks: レートや名前が変わった人
    await this.tops(); let ch = false; for (const k of ks) { const u = await this.ctx.storage.get('u:' + k), c = await this.card(k); if (this.place(k, u, c)) ch = true; } if (ch) await this.ctx.storage.put('top', this.top);
  }
  async board(d) { // 見る人への返事。本人を見分ける値は渡さず、自分の順位だけ教える
    const S = this.ctx.storage, h = await hash(d.key), own = await S.get('s:' + h), u = own && await S.get('u:' + own), k = own || h;
    if (u && typeof d.hide === 'boolean' && d.hide !== !!u.hide) { u.hide = d.hide; await S.put('u:' + k, u); await this.rank([k]); }
    const t = await this.tops(), c = await this.card(k); return { l: t.map(l => l.slice(0, BOARD.show).map(e => [e.n, e.r, e.g])), me: t.map((l, m) => ({ i: l.findIndex(e => e.k === k), r: c.r[m], g: c.g[m] })), on: !!u, hide: !!u?.hide, min: BOARD.min };
  }
  async account(op, d) {
    const S = this.ctx.storage, h = await hash(d.key), k = await S.get('s:' + h), u = k && await S.get('u:' + k); if (!u) return { on: false };
    if (op === 'who') { if (d.name && d.name !== u.name) { u.name = d.name; await S.put('u:' + k, u); await this.rank([k]); } return { on: true, by: Object.keys(u.l), name: u.name }; }
    if (op === 'conf') { // ゲームの設定。中身は遊ぶ人の画面で確かめてから使う
      if (d.conf === undefined) return { on: true, conf: (await S.get('c:' + k)) || '' }; let o; try { o = JSON.parse(d.conf); } catch (e) { /* 読めない */ } if (!o || typeof o !== 'object' || Array.isArray(o) || d.conf.length > 4000) return { on: true, ok: false };
      if (await S.get('c:' + k) !== d.conf) await S.put('c:' + k, d.conf); return { on: true, ok: true };
    }
    if (op === 'logout') { await this.out(k, h); return { on: false }; }
    if (op === 'erase') { const v = await S.get('i:' + k); for (const o of v?.orders || []) { const q = await S.get('o:' + o); if (q) await S.put('o:' + o, { ...q, k: '' }); } await S.delete([...Object.values(u.l), ...u.s.map(x => 's:' + x), 'u:' + k, 'r:' + k, 'i:' + k, 'c:' + k]); await this.rank([k]); return { on: false, erased: true }; } // つないだ会社の番号、名前、レートをすべて消す
  }
  async bag(k) { return { own: {}, eq: {}, xp: {}, prem: {}, st: { m: 0, w: 0, k: 0 }, pl: {}, day: '', got: 0, orders: [], ...(await this.ctx.storage.get('i:' + k)) }; }
  gift(v) { return F.PASS.gift > 0 && (v.pl[F.PASS.season] || []).length >= F.PASS.gift; } // リリース記念の有料パス。遊んだ日(日本時間)は連続でなくてよい
  worn(v, test) { const o = {}; for (const s in F.SLOTS) { const id = v.eq[s]; o[s] = id && F.owns(v, id, test) ? id : s + '00'; } return o; } // 今使える装備
  async goods(op, d) { // 持ち物。購入の記録は、支払いの知らせ(署名を確かめたもの)でだけ書き換わる
    const S = this.ctx.storage;
    if (op === 'xp') { const day = new Date(Date.now() + 324e5).toISOString().slice(0, 10), out = [], n = F.PASS.season; for (const x of d.l) { const v = await this.bag(x.u), had = F.items.filter(q => q.goal && F.owns(v, q.id)), pl = v.pl[n] ||= v.got ? [v.day] : []; if (v.day !== day) { v.day = day; v.got = 0; } const add = Math.max(0, Math.min(x.x, F.PASS.cap - v.got)), from = v.xp[n] || 0; v.got += add; v.xp[n] = from + add; v.st = { m: v.st.m + 1, w: v.st.w + (x.w ? 1 : 0), k: v.st.k + (x.k || 0) }; if (pl.length < 40 && !pl.includes(day)) pl.push(day); const gift = this.gift(v) && (!v.prem[n] || v.prem[n] === 't'); if (gift) v.prem[n] = 'g'; await S.put('i:' + x.u, v); out.push({ add, from, to: from + add, full: v.got >= F.PASS.cap, gift, days: pl.length, won: F.items.filter(q => q.goal && F.owns(v, q.id) && !had.includes(q)).map(q => q.id) }); } return out; }
    if (op === 'paid') { const o = await S.get('o:' + d.order); if (!o || o.done || d.cur !== 'jpy' || d.sum !== o.price) return { ok: false }; o.done = Date.now(); o.pi = d.pi; const w = { ['o:' + d.order]: o, ['y:' + d.pi]: d.order }; if (o.k) { const v = await this.bag(o.k), mark = o.test ? 't' : 'p'; if (o.id === F.PASS.id) v.prem[F.PASS.season] = mark; else v.own[o.id] = mark; w['i:' + o.k] = v; } await S.put(w); return { ok: true }; }
    if (op === 'refund') { const n = d.pi && await S.get('y:' + d.pi), o = n && await S.get('o:' + n); if (!o || o.back) return { ok: false }; o.back = Date.now(); const w = { ['o:' + n]: o }; if (o.k) { const v = await this.bag(o.k); if (o.id === F.PASS.id) { if (this.gift(v)) v.prem[F.PASS.season] = 'g'; else delete v.prem[F.PASS.season]; } else delete v.own[o.id]; w['i:' + o.k] = v; } await S.put(w); return { ok: true }; }
    const k = await this.who(d.key), v = await this.bag(k); if (op === 'look') return { u: k, lo: this.worn(v, d.test) }; const u = await S.get('u:' + k), on = !!(u && await S.get('s:' + await hash(d.key)));
    if (op === 'equip') { const x = F.by[d.id]; if (!x || !F.owns(v, d.id, d.test)) return { error: 'own' }; v.eq[x.slot] = d.id; await S.put('i:' + k, v); }
    if (op === 'order') { const pass = d.id === F.PASS.id, has = pass ? v.prem[F.PASS.season] : v.own[d.id]; if (!on) return { error: 'login' }; if (has && (has !== 't' || d.test)) return { error: 'have' }; const n = hex(12), old = []; for (const q of v.orders) { const o = await S.get('o:' + q); if (o && !o.done && Date.now() - o.at > 2 * 864e5) await S.delete('o:' + q); else if (o) old.push(q); } if (old.length > 300) return { error: 'many' }; v.orders = [...old, n]; await S.put({ ['o:' + n]: { k, id: d.id, price: d.price, test: !!d.test, at: Date.now() }, ['i:' + k]: v }); return { order: n }; }
    if (op === 'inv' && d.play && F.PLAY_FREE && (!v.prem[F.PASS.season] || v.prem[F.PASS.season] === 't')) { v.prem[F.PASS.season] = 'g'; await S.put('i:' + k, v); } // /play に来た人には全員に配る
    return { own: v.own, eq: this.worn(v, d.test), xp: v.xp, prem: v.prem, st: v.st, days: (v.pl[F.PASS.season] || []).length, got: v.day === new Date(Date.now() + 324e5).toISOString().slice(0, 10) ? v.got : 0, login: on };
  }
  counts() { const w = [0, 0, 0, 0], p = [0, 0, 0, 0]; for (const [, a] of this.all()) if (a.m >= 0) w[a.m]++; for (const c in this.rooms) p[this.rooms[c].m] += this.rooms[c].n; return { w, p }; }
  tell(only) { const c = this.counts(), s = JSON.stringify(c); if (only) return this.put(only, [['_n', c]]); if (s === this.sent) return; this.sent = s; for (const [ws] of this.all()) this.put(ws, [['_n', c]]); }
  save() { const now = Date.now(); for (const c in this.rooms) if (now - this.rooms[c].at > (RULES[this.rooms[c].m].mins + 2) * 60000) delete this.rooms[c]; return this.ctx.storage.put('rooms', this.rooms); }

  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/count') { const d = await req.json(), r = this.rooms[d.code]; if (r) { if (d.over || d.n < 1) delete this.rooms[d.code]; else { r.n = d.n; } await this.save(); this.tell(); if (this.rooms[d.code]) await this.match(); } return json(0); } // 部屋からの知らせ(外からは届かない)
    if (u.pathname === '/bench') { const now = Date.now(); for (const [k, t] of this.bench) if (t < now) this.bench.delete(k); this.bench.set((await req.json()).k, now + BENCH); return json(0); }
    if (u.pathname === '/result') { const d = await req.json(), m = d.mode; const c = []; for (const x of d.res) c.push(await this.card(x.k)); const to = elo(d.res.map((x, i) => ({ r: c[i].r[m], g: c[i].g[m], s: x.s }))), out = d.res.map((x, i) => [c[i].r[m], to[i]]); for (let i = 0; i < c.length; i++) { c[i].r[m] = to[i]; c[i].g[m]++; await this.ctx.storage.put('r:' + d.res[i].k, c[i]); } await this.rank(d.res.map(x => x.k)); return json(out); }
    if (u.pathname === '/slow') { const now = Date.now(), { ip } = await req.json(); if (this.tries.size > 5000) for (const [q, l] of this.tries) if (now - l[l.length - 1] > 60000) this.tries.delete(q); const l = (this.tries.get(ip) || []).filter(t => now - t < 60000), over = l.length >= 10; if (!over) l.push(now); this.tries.set(ip, l); return json(over); }
    if (u.pathname === '/login') return json(await this.ctx.blockConcurrencyWhile(async () => this.login(await req.json()))); // ログイン(auth.js から。外からは届かない)
    if (u.pathname === '/who' || u.pathname === '/logout' || u.pathname === '/erase' || u.pathname === '/conf') return json(await this.account(u.pathname.slice(1), await req.json()));
    if (/^\/(xp|paid|refund|look|equip|order|inv)$/.test(u.pathname)) { const d = await req.json(); return json(await this.ctx.blockConcurrencyWhile(() => this.goods(u.pathname.slice(1), d))); }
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
    if (op === 'top') { if (/^[a-f0-9]{32}$/.test(d?.key)) this.put(ws, [['_top', await this.board(d)]]); return; }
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
