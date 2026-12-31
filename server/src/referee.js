// 対戦の審判。撃った側や部屋の主の言い分をそのまま信じず、命中・体力・得点・移動をサーバーで確かめる
// 数字は game.js の CFG / WEAPONS / PVP と SPAWNS に合わせてある。片方を変えたら、もう片方も変える
const HP = 100, REGEN_DELAY = 4000, REGEN = 40, RESPAWN = 2700, PROTECT = 3500, STREAK = 5, LOW = 30, ZERO = 13;
const SPEED = 42, BURST = 30, EYE = 1.6, EYE_LOW = .95; // 1秒に動ける距離と、回線の乱れのために見逃す距離(m)
const KICK = 30; // 怪しさがここまでたまると外す。1秒に1ずつ減る
export const SPAWNS = [...[[6, 0, 27], [17, 0, 29], [17, 0, -29], [6, 0, -29], [28, 0, -4], [28, 0, 4], [16, 0, -1], [0, 0, 17], [10, 0, -9], [10, 0, 9], [29, 3.2, -29], [29, 3.2, 29], [29, 0, -17], [29, 0, 17], [17, 0, 8], [17, 0, -8]].flatMap(([x, y, z]) => [[x, y, z], [-x, y, -z]]), /* 前の版の場所。開いたままの古い画面のために残す */ [0, 0, 28], [0, 0, -28], [28, 0, 10], [-28, 0, -10], [24, 3.2, 21], [-24, 3.2, -21], [24, 3.2, -21], [-24, 3.2, 21], [12, 0, 12], [-12, 0, -12], [46, 5, -3], [-46, 5, -3]];
export const SOLIDS = (() => { // game.js の地形のうち、当たり判定のある箱
  const l = [], box = (x, y, z, w, h, d) => l.push([x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2]), flat = (x, y, z, w, d) => box(x, y - 1, z, w, 1, d);
  flat(0, 0, 0, 64, 64); box(0, 0, 0, 9, 4.5, 9); box(0, 4.5, 0, 11, .5, 11); box(0, 5, 0, 1.4, 9, 1.4); box(0, 14, 0, .5, 3, .5); for (const s of [-1, 1]) { box(s * 4.54, 2, 0, .06, .25, 7); box(0, 2, s * 4.54, 7, .25, .06); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(sx * 24, 0, sz * 24, 12, 3.2, 12); for (let i = 0; i < 7; i++) box(sx * (17.4 - i * .8), 0, sz * 26, .8, 3.2 - (i + 1) * .4, 4); box(sx * 28, 3.2, sz * 24, .5, 1.1, 8); box(sx * 24, 1.6, sz * 17.96, 9, .2, .06); }
  for (const s of [-1, 1]) {
    box(s * 14, 0, 0, 1, 2.6, 9); box(0, 0, s * 15, 9, 2.6, 1); box(s * 25, 0, 4, 3, 2.4, 3); box(s * 25, 2.4, 4.4, 2, 1.4, 2); box(s * 25, 0, -5, 2.4, 1.3, 4);
    box(8, 0, s * 9.5, 2.2, 1.4, 2.2); box(-8, 0, s * 9.5, 2.2, 2.2, 2.2); box(s * 5, 0, s * 25, 5, 1.3, 2); box(s * -6, 0, s * 27, 2, 2, 2);
  }
  for (const [x, z] of [[46, 0], [-46, 0], [0, 46], [0, -46]]) { flat(x, 5, z, 14, 14); box(x + (x ? 0 : 4), 5, z + (z ? 0 : 4), 2.4, 1.6, 2.4); }
  return l;
})();
const slim = SOLIDS.map(b => { const o = b.slice(); for (let i = 0; i < 3; i++) { const m = Math.min(.3, (b[i + 3] - b[i]) * .35); o[i] += m; o[i + 3] -= m; } return o; }); // 位置のずれで正しい命中を消さないよう、壁は少し細く見る
const blocked = (a, b) => slim.some(s => { let t0 = 0, t1 = 1; for (let i = 0; i < 3; i++) { const d = b[i] - a[i]; if (Math.abs(d) < 1e-9) { if (a[i] < s[i] || a[i] > s[i + 3]) return false; continue; } let u = (s[i] - a[i]) / d, v = (s[i + 3] - a[i]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; } return true; });
const inside = p => slim.some(s => p[0] > s[0] && p[0] < s[3] && p[1] + .9 > s[1] && p[1] + .9 < s[4] && p[2] > s[2] && p[2] < s[5]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), num = Number.isFinite, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const vec = a => Array.isArray(a) && a.length === 3 && a.every(v => num(v) && Math.abs(v) < 400) ? a : null;
// 武器ごとの上限。0 ライフル、1 ショットガン、2 ランチャー、3 近接、4 重力グレネード、5 軌道砲、6 ブレード。times: [ミリ秒, その間に当てられる回数]
const ARMS = [
  { max: () => 45, range: 130, times: [[1000, 18], [4000, 38]] },
  { max: d => 400 * clamp(1 - (d - 8) / 17.5, .08, 1), range: 130, times: [[1400, 4], [6000, 9]] },
  { max: () => 116, near: 10, ev: 'boom' }, { max: () => 150, range: 6, times: [[1200, 4]] }, { max: () => 110, near: 9.5, ev: 'well' }, { max: () => 900, near: 14, flat: true, ev: 'strike' },
  { max: () => 150, range: 6.5, times: [[1300, 5]] }, // 6 ブレード
];

// 狙い方の見張り。人の手では続かない動きだけを数える。回線の乱れや偶然でも1回は起きるので、くり返したときだけ外す
const DEG = 180 / Math.PI, LOOK = { aim: 7, wide: 14, snap: 25, snaps: [5, 8], shots: 120, rate: .93 };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), eyeOf = h => [h.p[0], h.p[1] + (h.low ? EYE_LOW : EYE), h.p[2]];
// 向き(yaw, pitch)と相手の体との角度のずれ(度)。体の太さのぶんは引く
function off(h, yaw, pitch, q) {
  const e = eyeOf(h), c = Math.cos(pitch), v = [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; let best = 180;
  for (const y of q.low ? [.2, .6, 1] : [.2, .7, 1.2, 1.7]) { const d = [q.p[0] - e[0], q.p[1] + y - e[1], q.p[2] - e[2]], l = Math.hypot(...d) || .01; best = Math.min(best, Math.acos(clamp((v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l, -1, 1)) * DEG - Math.atan(.5 / l) * DEG); }
  return Math.max(0, best);
}
const turned = (a, b) => Math.hypot(wrap(b.y - a.y) * Math.cos(a.x), b.x - a.x) * DEG;

export class Referee {
  constructor(send, kick, done = () => {}) { this.send = send; this.kick = kick; this.done = done; this.rule = null; this.host = 1; this.ids = () => []; // rule: 相手さがしの試合の決まり
    this.teams = new Map(); this.m = null; }
  // 試合の用意。old: サーバーが眠っていた間の試合を、部屋の主の記録から続ける
  begin(d, now, old) { if (this.rule?.rated) this.teams = new Map(this.ids().sort((a, b) => a - b).map((id, i) => [id, this.rule.size ? i % 2 : -1])); /* 部屋の主には決めさせない */ this.m = { gone: [], old: !!old, t0: now - (old ? d.el : 0), goal: clamp(d.goal | 0, 1, 99), min: clamp(d.min | 0, 1, 60), size: clamp(d.size | 0, 0, 3), score: old && Array.isArray(d.sc) ? [d.sc[0] | 0, d.sc[1] | 0] : [0, 0], over: false, e: new Map() }; for (const [id, t] of this.teams) this.ent(id, t, old); }
  ent(id, t = -1, free = false) { const e = { id, t, k: 0, d: 0, hp: 0, dead: -1e9, safe: 0, hurt: 0, hist: [], tok: BURST, at: 0, free, fires: new Map(), ev: [], nades: 0, rockets: 0, streak: 0, strike: 0, bad: 0, badT: 0, under: 0, fix: 0, slack: 0, slackT: 0, todo: [], snaps: [], met: new Map(), fired: 0, landed: 0 }; this.m.e.set(id, e); return e; }
  mates(a, b) { return this.m.size > 0 && a !== b && a.t >= 0 && a.t === b.t; }
  left(id, now) { // 試合中に抜けた人は、レート戦では最下位になる
    const m = this.m, e = m?.e.get(id); this.teams.delete(id); m?.e.delete(id); if (!this.rule?.rated || !m || m.over || !e || id >= 100) return;
    m.gone.push(id); if (m.e.size < 2) this.finish();
  }
  finish() { const m = this.m; if (!m || m.over) return; m.over = true; this.send(0, 'end', 0, this.host); this.done(m.old ? null : [...[...m.e.values()].filter(e => e.id < 100).map(e => ({ id: e.id, s: e.k })), ...m.gone.map(id => ({ id, s: -1 }))]); }
  // 怪しい動きの点数。回線の乱れでもたまに起きるので、続いたときだけ外す
  flag(e, n, now) { e.bad = Math.max(0, e.bad - (now - e.badT) / 1000) + n; e.badT = now; if (e.bad > KICK) this.caught(e, 'bad'); }
  caught(e, why) { if (e.id >= 100 || e.out) return; e.out = why; console.log('cheat', why); this.kick(e.id); }
  // 命中のたびに、その前後の視点を少し待ってから調べる(視点は最大 50ms 遅れて届くため)
  judge(e, now) {
    while (e.todo.length && now - e.todo[0].t > 130) {
      const { t, w, q } = e.todo.shift(), l = e.hist.filter(h => h.t > t - 500 && h.t <= t + 130); if (l.length < 3) continue;
      // 1) 相手のほうを向いていないのに当たる。途中を通り過ぎただけの場合も、向いたとみなす
      const near = l.filter(h => h.t > t - 260); let best = 180; near.forEach((h, i) => { const a = near[i - 1] || h; for (let k = 0; k <= 8 && best > 0; k++) for (const p of q) best = Math.min(best, off(h, a.y + wrap(h.y - a.y) * k / 8, a.x + (h.x - a.x) * k / 8, p)); });
      if (best > (w ? LOOK.wide : LOOK.aim)) this.flag(e, 4, now);
      // 2) 大きな向きの変更が、始まりから終わりまで1回の通信の間(約0.05秒)に収まり、ぴったり敵で止まる
      if (now - e.metT > 1200 || e.metO !== q.id) { let snap = 0; for (let i = 2; i < l.length - 1; i++) if (l[i].t <= t + 60 && l[i].t - l[i - 1].t < 80 && turned(l[i - 1], l[i]) > LOOK.snap && turned(l[i - 2], l[i - 1]) < 8 && turned(l[i], l[i + 1]) < 8 && q.some(p => off(l[i], l[i].y, l[i].x, p) < 2)) snap = 1; e.snaps.push(snap); if (e.snaps.length > LOOK.snaps[1]) e.snaps.shift(); if (e.snaps.filter(Boolean).length >= LOOK.snaps[0]) this.caught(e, 'snap'); }
      e.metT = t; e.metO = q.id;
    }
  }
  // 横に動いている相手を狙って撃った回数と、当てた回数。近すぎる相手と止まっている相手は数えない
  moving(e, o, now) { const h = e.hist[e.hist.length - 1], l = o.hist, b = l[l.length - 1], a = l.find(q => b && b.t - q.t < 350); if (!h || !b || !a || b.t - a.t < 150 || now - b.t > 400) return false; const d = dist(h.p, b.p), x = b.p[0] - h.p[0], z = b.p[2] - h.p[2], f = Math.hypot(x, z) || 1; return d > 9 && Math.abs((b.p[0] - a.p[0]) * z - (b.p[2] - a.p[2]) * x) / f / (b.t - a.t) * 1000 > 3.5; }
  fire(e, now) {
    const h = e.hist[e.hist.length - 1]; if (!h || e.id >= 100) return; let hit = e.tick && now - e.tick < 60; e.tick = 0;
    if (!hit && ![...this.m.e.values()].some(o => o !== e && o.hp > 0 && !this.mates(e, o) && this.moving(e, o, now) && off(h, h.y, h.x, o.hist[o.hist.length - 1]) < 10)) return;
    e.fired++; if (hit) e.landed++; if (e.fired >= LOOK.shots) { if (e.landed / e.fired >= LOOK.rate) this.caught(e, 'rate'); e.fired >>= 1; e.landed >>= 1; }
  }
  hpOf(e, now) { return e.hp <= 0 ? 0 : Math.min(HP, e.hp + Math.max(0, now - e.hurt - REGEN_DELAY) / 1000 * REGEN); }

  // 1通ずつ調べ、回してよい中身を返す。null なら捨てる
  check(k, d, f, to, now) {
    const m = this.m, e = m?.e.get(f), host = f === this.host, R = this.rule; if (R?.rated && m && !m.over && now - m.t0 > R.mins * 60000) { this.finish(); return null; }
    switch (k) {
      case 'hello': case 'team': return to === this.host && !host ? d ?? 0 : null;
      case 'sync': return host ? this.sync(d, now) : null;
      case 'start': if (!host || !d || !num(d.el)) return null; if (R) { if (!to && (m || (R.rated && this.ids().length < 2))) return null; d = { el: to ? d.el : 0, goal: R.goal, min: R.mins, size: R.size }; } if (!to) this.begin(d, now); return d;
      case 'end': if (!host || !m || m.over || !(Math.max(...(m.size ? m.score : [...m.e.values()].map(q => q.k))) >= m.goal || now - m.t0 > m.min * 60000 - 5000)) return null; if (R?.rated) { this.finish(); return null; } m.over = true; this.done(null); return 0;
    }
    if (!m || m.over || !e) return null;
    switch (k) {
      case 'p': return this.move(e, d, now);
      case 'hit': this.hit(e, d, m.e.get(to), now); return null;
      case 'self': if (num(d?.d) && d.d > 0 && e.hp > 0) { e.selfAt = now; this.damage(e, Math.min(999, d.d), 0, false, now); } return null;
      case 'act': if (d === 2) e.safe = 0; return (d === 1 || d === 2) && e.hp > 0 ? d : null;
      case 'shot': if (!(e.hp > 0 || now - e.dead < 400) || !Array.isArray(d?.e) || !(d.w === 0 || d.w === 1) || !this.often(e, 's' + d.w, d.w ? [[1400, 4]] : [[1000, 18]], now)) return null; e.safe = 0; if (!d.w) this.fire(e, now); return { w: d.w, e: d.e.slice(0, 12).filter(vec) };
      case 'rocket': case 'nade': case 'boom': case 'well': case 'strike': return this.gadget(k, e, d, now);
    }
    return null;
  }
  sync(d, now) {
    if (!d || !Array.isArray(d.p)) return null; const R = this.rule, on = new Set(this.ids()), l = d.p.filter(x => Array.isArray(x) && Number.isInteger(x[0]) && x[0] > 0 && x[0] < 200 && (x[0] >= 100 ? !R?.rated : on.has(x[0]))).slice(0, 16), run = this.m && !this.m.over;
    this.teams = new Map(l.map(x => [x[0], clamp(x[4] | 0, -1, 1)])); if (d.on && !this.m && num(d.el)) { this.begin(d, now, true); for (const x of l) Object.assign(this.m.e.get(x[0]), { k: x[2] | 0, d: x[3] | 0 }); }
    else if (run && d.on) { for (const [id, t] of this.teams) { const e = this.m.e.get(id) || this.ent(id, t); if (e.t < 0) e.t = t; } for (const id of [...this.m.e.keys()]) if (id >= 100 && !this.teams.has(id)) this.m.e.delete(id); } // 試合中のチーム替えは認めない
    const m = this.m, o = { on: !!d.on, el: num(d.el) ? d.el : 0, size: clamp(d.size | 0, 0, 3), sc: m ? m.score : [0, 0], p: l.map(([id, n]) => { const e = m?.e.get(id); return [id, String(n ?? '').slice(0, 24), e?.k ?? 0, e?.d ?? 0, m && !m.over && d.on ? e?.t ?? -1 : this.teams.get(id)]; }) };
    if (m && d.on) o.el = now - m.t0; return o;
  }
  move(e, d, now) {
    if (!Array.isArray(d) || d.length !== 6 || !d.every(num)) return null; const p = d.slice(0, 3), up = !!(d[5] & 4), last = e.hist[e.hist.length - 1];
    const gap = now - e.at; if (e.at && gap > 400) { e.slack = Math.min(30, gap * .03); e.slackT = now + 1000; } // 回線が止まっていた分だけ、まとめて届く動きを見逃す
    e.tok = Math.min(BURST + (now < e.slackT ? e.slack : 0), e.tok + gap / 1000 * SPEED); e.at = now;
    if (e.hp <= 0) {
      if (!up || (!e.free && (now - e.dead < RESPAWN || !SPAWNS.some(s => dist(s, p) < 8)))) return [...p, d[3], d[4], d[5] & 11];
      Object.assign(e, { hp: HP, hurt: 0, safe: now + PROTECT, hist: [], nades: 1, rockets: 6, streak: 0, strike: 0, under: 0, tok: BURST, free: false });
    } else if (last) {
      const go = dist(last.p, p); if (go > e.tok || inside(p)) { if (now - e.fix > 600) { e.fix = now; if (go > e.tok) this.flag(e, 5, now); /* 戻す指示が届くまでの分は数えない */ this.send(e.id, 'fix', last.p, 0); } return [...last.p, d[3], d[4], d[5] & 11 | 4 | (now < e.safe ? 16 : 0)]; }
      e.tok -= go;
    }
    const h = { t: now, p, low: !!(d[5] & 2), y: d[3], x: clamp(d[4], -1.6, 1.6) }; e.hist.push(h); if (e.hist.length > 20) e.hist.shift(); this.judge(e, now); if (e.out) return null;
    // 落下と床下の危険区域。本人が知らせてこないときは、こちらで減らす
    if (p[1] < -34) this.damage(e, 999, 0, false, now); else if (p[1] < -1.2 && (now - this.m.t0) / 1000 % (LOW + ZERO) > LOW + .5) { e.under ||= now; if (now - e.under > 3000 && now - Math.max(e.selfAt || 0, e.unT || 0) > 1000) { e.unT = now; this.damage(e, 40, 0, false, now); } } else e.under = 0;
    return [...p, d[3], d[4], d[5] & 11 | (e.hp > 0 ? 4 : 0) | (now < e.safe ? 16 : 0)];
  }
  often(e, key, times, now) { let l = e.fires.get(key); if (!l) e.fires.set(key, l = []); while (l.length && now - l[0] > 6500) l.shift(); if (times.some(([ms, n]) => l.filter(t => now - t < ms).length >= n)) return false; l.push(now); return true; }
  gadget(k, e, d, now) {
    const p = vec(d?.p), me = e.hist[e.hist.length - 1]?.p, late = ms => { const i = e.ev.findIndex(q => q.k === (k === 'boom' ? 'rocket' : 'nade') && now - q.t < ms); return i >= 0 && e.ev.splice(i, 1); }; if (!p || !me) return null; e.ev = e.ev.filter(q => now - q.t < 6000);
    if (k === 'rocket' || k === 'nade') { const v = vec(d.v), key = k === 'rocket' ? 'rockets' : 'nades'; if (!v || !(e.hp > 0) || e[key] < 1 || dist(p, me) > 12) return null; e[key]--; e.safe = 0; e.ev.push({ k, t: now }); return { p, v }; }
    if (k === 'boom' && !late(5000)) return null; if (k === 'well' && !late(2500)) return null; if (k === 'strike') { if (!e.strike || !(e.hp > 0) || dist(p, me) > 100) return null; e.strike = 0; e.safe = 0; }
    e.ev.push({ k, t: now, p, got: new Set() }); return { p };
  }
  hit(e, d, o, now) {
    const w = ARMS[d?.w]; if (!w || !o || o === e || !num(d.d) || d.d <= 0) return; if (!w.ev && !this.often(e, d.w === 0 ? 0 : d.w + ':' + o.id, w.times, now)) return this.flag(e, 1, now); // 連射の速さ
    if (!(o.hp > 0) || this.mates(e, o)) return; const a = o.hist.filter(h => now - h.t < 700), s = e.hist.filter(h => now - h.t < 500).slice(-8); if (!a.length) a.push(...o.hist.slice(-1)); if (!s.length) s.push(...e.hist.slice(-1)); if (!a.length) return;
    let cap = 0;
    if (w.ev) { // 爆発は、先に届いた場所の近くにいた相手へ、1回だけ
      const wait = { boom: [0, 700], well: [2600, 5000], strike: [600, 2500] }[w.ev], q = e.ev.find(v => v.k === w.ev && !v.got.has(o.id) && now - v.t >= wait[0] && now - v.t <= wait[1] && a.some(h => (w.flat ? Math.hypot(h.p[0] - v.p[0], h.p[2] - v.p[2]) : dist(h.p, v.p)) < w.near)); if (!q) return this.flag(e, 1, now); q.got.add(o.id); cap = w.max();
    } else {
      if (!s.length || !(e.hp > 0 || now - e.dead < 400)) return; const far = Math.min(...s.map(h => Math.min(...a.map(q => dist(h.p, q.p))))); if (far > w.range) return this.flag(e, 2, now);
      const see = [...s].reverse().some(h => [...a].reverse().some(q => [1.1, 1.65, .4].some(y => !blocked([h.p[0], h.p[1] + (h.low ? EYE_LOW : EYE), h.p[2]], [q.p[0], q.p[1] + (q.low ? y * .6 : y), q.p[2]])))); if (!see) return this.flag(e, .3, now); // 壁ごしの命中
      cap = w.max(far); e.safe = 0; if (d.w < 2 && e.id < 100) { e.todo.push({ t: now, w: d.w, q: Object.assign(a.slice(), { id: o.id }) }); if (e.todo.length > 40) e.todo.shift(); if (!d.w && this.moving(e, o, now)) e.tick = now; }
    }
    if (now < o.safe) return; this.damage(o, Math.min(d.d, cap), e.id, !!d.h && d.w < 2, now, d.w);
  }
  damage(o, d, by, h, now, w = -1) {
    const m = this.m; o.hp = this.hpOf(o, now) - d; o.hurt = now;
    if (o.hp > .01) { this.send(o.id, 'hit', { d: Math.round(d), h, hp: +o.hp.toFixed(1) }, by); return; }
    o.hp = 0; o.todo = []; o.dead = now; o.d++; o.streak = 0; o.strike = 0; const e = by !== o.id && m.e.get(by), l = o.hist, b = l[l.length - 1], a = l[l.length - 2], s = a && b.t > a.t ? 1000 / Math.max(50, b.t - a.t) : 0;
    if (e) { e.k++; if (m.size && e.t >= 0) m.score[e.t]++; if (++e.streak % STREAK === 0) e.strike = 1; }
    this.send(0, 'die', { by, h, w, p: b?.p || [0, 0, 0], v: s ? b.p.map((v, i) => clamp((v - a.p[i]) * s, -30, 30)) : [0, 0, 0] }, o.id); o.hist = []; if (e && (this.rule?.rated || !m.old) && (m.size && e.t >= 0 ? m.score[e.t] : e.k) >= (this.rule?.goal ?? m.goal)) this.finish(); // 目標に届いた瞬間にサーバーが終わらせる。部屋の主に任せると、最後の1点が人によって食いちがう
  }
}
