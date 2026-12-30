'use strict';
// 効果音。素材ファイルは使わず、起動時に波形を計算して作る(配布サイズを増やさないため)。
// 1つの音は「破裂」「低い胴鳴り」「金属の響き」「余韻」などの層を重ねて作る。
(() => {
const R = 48000, TAU = Math.PI * 2;
let seed = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, r2 = (a, b) => a + rnd() * (b - a);
const buf = s => new Float32Array(Math.ceil(s * R));
const env = (x, d, atk, tau) => Math.min(1, x / atk) * Math.exp(-x / tau) * Math.min(1, (d - x) / Math.min(.02, d * .3));
// ノイズ層: f0→f1 へ動くフィルターを通す
function N(b, { t = 0, d = .1, g = 1, m = 'bp', f0 = 1000, f1 = f0, q = .7, atk = .0005, tau = d / 4 }) {
  let a = 0, c = 0; const s = Math.floor(t * R), n = Math.min(b.length - s, Math.floor(d * R)), k = 1 / q; let G1 = 0;
  for (let i = 0; i < n; i++) {
    const x = i / R; if (!(i & 15)) G1 = Math.tan(Math.PI * Math.min(.45, f0 * Math.pow(f1 / f0, x / d) / R));
    const v = rnd() * 2 - 1, h = (v - (k + G1) * a - c) / (1 + G1 * (G1 + k)), bp = G1 * h + a, lp = G1 * bp + c; a = G1 * h + bp; c = G1 * bp + lp;
    b[s + i] += (m === 'bp' ? bp * k : m === 'lp' ? lp : h) * g * env(x, d, atk, tau);
  }
}
// 音程のある層: f0 から f1 へ素早く下がる(上がる)。fm で金属やエネルギーの質感を足す
function T(b, { t = 0, d = .1, g = 1, f0 = 200, f1 = f0, k = d / 4, tau = d / 4, atk = .001, fm = 0, fi = 0, sh = 0 }) {
  const s = Math.floor(t * R), n = Math.min(b.length - s, Math.floor(d * R)); let p = 0, q = 0;
  for (let i = 0; i < n; i++) { const x = i / R, f = f1 + (f0 - f1) * Math.exp(-x / k); p += f / R; q += f * fm / R; let v = Math.sin(TAU * p + Math.sin(TAU * q) * fi * Math.exp(-x / tau)); if (sh) v = Math.tanh(v * sh); b[s + i] += v * g * env(x, d, atk, tau); }
}
// 金属の響き: 整数倍でない音を重ねる
function M(b, { t = 0, g = 1, f = 1000, n = 6, tau = .04 }) { for (let i = 0; i < n; i++) { const w = tau * r2(.5, 1.3) / (1 + i * .25); T(b, { t, d: Math.min(w * 7, b.length / R - t), g: g * r2(.4, 1) / (1 + i * .35), f0: f * (1 + i * r2(.42, .71)), tau: w, atk: .0003 }); } }
const click = (b, t, g, f = 2600, tau = .012) => { N(b, { t, d: .03, g, f0: f * 1.4, f1: f * .6, q: 1.2, tau: .004 }); M(b, { t, g: g * .35, f, tau }); T(b, { t, d: .05, g: g * .4, f0: 260, f1: 120, tau: .012 }); };
function done(b, drive = 1, peak = .9) { let dc = 0, y = 0, m = 0; for (let i = 0; i < b.length; i++) { const v = Math.tanh(b[i] * drive); y = v - dc + .9985 * y; dc = v; b[i] = y; m = Math.max(m, Math.abs(y)); } const k = peak / (m || 1); for (let i = 0; i < b.length; i++) b[i] *= k; return b; }

// つなぎ目のないくり返し音: 余分に作った終わりを始まりに重ねる
function loop(sec, f) { const x = .3, b = buf(sec + x), n = b.length - Math.floor(x * R), m = b.length - n; f(b); done(b, 1, .8); const o = b.slice(0, n); for (let i = 0; i < m; i++) o[i] = b[i] * Math.sqrt(i / m) + b[n + i] * Math.sqrt(1 - i / m); return o; }
const hum = (b, f, am, depth, h) => { const n = b.length; let p = 0, q = 0; for (let i = 0; i < n; i++) { p += f / R; q += am / R; let v = 0; for (let j = 0; j < h.length; j++) v += h[j] * Math.sin(TAU * p * (j + 1) + 1.2 * Math.sin(TAU * p * .5)); b[i] += v * (1 - depth + depth * (.5 + .5 * Math.sin(TAU * q))); } };
const hiss = (b, g, f, q, am = 0) => { const c = buf(b.length / R); N(c, { d: b.length / R, g, f0: f, q, atk: .0001, tau: 1e6 }); for (let i = 0; i < b.length; i++) b[i] += c[i] * (am ? .5 + .5 * Math.sin(TAU * am * i / R) : 1); };

const MAKE = {
  // 敵の気配。方向が分かりやすいよう、耳が向きを聞き分けやすい高い成分を入れてある
  foestep: [5, () => { const b = buf(.26), u = r2(.88, 1.14); T(b, { d: .1, g: .5, f0: 150 * u, f1: 80, tau: .018 }); N(b, { d: .05, g: 2.6, f0: 2600 * u, f1: 1100, q: .8, tau: .01 }); N(b, { d: .03, g: 1.5, m: 'hp', f0: 5200, tau: .006 }); M(b, { t: .003, g: .16, f: 1250 * u, n: 5, tau: .028 }); N(b, { t: r2(.05, .08), d: .06, g: .7, f0: 3400 * u, q: 1, tau: .012 }); return done(b, 1.2); }],
  hdrone: [1, () => loop(1.2, b => { hum(b, 210, 25, .55, [.5, .35, .3, .2, .14, .1]); hiss(b, .5, 3600, 1.2, 25); })],
  hchaser: [1, () => loop(1.2, b => { hum(b, 330, 15, .8, [.5, .3, .35, .2, .2]); hiss(b, .6, 4400, 1.4, 15); })],
  hheavy: [1, () => loop(1.6, b => { hum(b, 75, 7.5, .5, [.8, .6, .4, .4, .25, .2, .15]); hiss(b, .6, 1900, .9, 7.5); })],
  hboss: [1, () => loop(2, b => { hum(b, 50, 3, .5, [1, .7, .5, .4, .3, .25, .2]); hiss(b, .7, 1200, .8, 3); })],
  jet: [1, () => loop(1.4, b => { hiss(b, 1, 1500, .6); hiss(b, .7, 4200, .9); })],
  rifle: [4, () => { const b = buf(.42), u = r2(.94, 1.06); N(b, { d: .012, g: 1.6, m: 'hp', f0: 3500, tau: .003 }); N(b, { d: .12, g: 3.4, f0: 3100 * u, f1: 800, q: .6, tau: .026 }); T(b, { d: .16, g: .95, f0: 230 * u, f1: 58, k: .022, tau: .038 }); T(b, { d: .07, g: .32, f0: 2300 * u, f1: 380, k: .016, tau: .018, fm: 1.51, fi: 2.2 }); N(b, { t: .004, d: .4, g: .42, m: 'lp', f0: 2200, f1: 260, tau: .085 }); M(b, { t: .028, g: .1, f: 1750 * u, tau: .02 }); return done(b, 1.5); }],
  shotgun: [3, () => { const b = buf(.95), u = r2(.95, 1.05); N(b, { d: .02, g: 1.8, m: 'hp', f0: 2400, tau: .005 }); N(b, { d: .24, g: 4.2, f0: 1900 * u, f1: 380, q: .5, tau: .055 }); T(b, { d: .4, g: 1.35, f0: 165 * u, f1: 38, k: .04, tau: .09 }); T(b, { d: .1, g: .3, f0: 1200, f1: 180, k: .02, tau: .025, fm: 1.41, fi: 3 }); N(b, { t: .006, d: .9, g: .75, m: 'lp', f0: 1500, f1: 130, tau: .19 }); return done(b, 1.9); }],
  pump: [2, () => { const b = buf(.36); N(b, { t: 0, d: .09, g: .35, f0: 1500, f1: 2600, q: 1.4, atk: .03, tau: .05 }); click(b, .07, 1, 1500, .016); N(b, { t: .15, d: .08, g: .35, f0: 2600, f1: 1400, q: 1.4, atk: .03, tau: .05 }); click(b, .22, 1.2, 1900, .02); return done(b); }],
  launcher: [2, () => { const b = buf(1.1); T(b, { d: .5, g: 1.8, f0: 210, f1: 42, k: .06, tau: .12 }); T(b, { d: .45, g: .55, f0: 190, f1: 900, k: .13, tau: .12, atk: .01, fm: 2.01, fi: 3, sh: 1.5 }); N(b, { d: .06, g: 1.3, f0: 1300, f1: 500, tau: .014 }); N(b, { t: .01, d: 1, g: .9, f0: 2400, f1: 260, q: .8, atk: .012, tau: .21 }); return done(b, 1.5); }],
  enemy: [3, () => { const b = buf(.34), u = r2(.92, 1.08); T(b, { d: .2, g: 1, f0: 1050 * u, f1: 170, k: .04, tau: .05, fm: .5, fi: 2.4, sh: 1.4 }); N(b, { d: .06, g: .8, f0: 2100, f1: 700, tau: .012 }); T(b, { d: .1, g: .7, f0: 180, f1: 70, tau: .026 }); N(b, { d: .32, g: .2, m: 'lp', f0: 1800, f1: 300, tau: .07 }); return done(b, 1.3); }],
  impact: [4, () => { const b = buf(.16), u = r2(.8, 1.3); N(b, { d: .04, g: 1, f0: 3200 * u, f1: 1100, tau: .007 }); M(b, { g: .34, f: 1900 * u, n: 5, tau: .022 }); return done(b); }],
  hit: [2, () => { const b = buf(.09); N(b, { d: .02, g: .7, f0: 3600, f1: 2200, q: 1.4, tau: .004 }); T(b, { d: .07, g: 1, f0: 1500, f1: 900, tau: .012 }); return done(b); }],
  head: [1, () => { const b = buf(.4); N(b, { d: .015, g: .8, m: 'hp', f0: 4000, tau: .003 }); for (const [f, g] of [[2350, 1], [3560, .5], [5230, .28]]) T(b, { d: .38, g, f0: f, tau: .065, atk: .0005 }); return done(b); }],
  kill: [1, () => { const b = buf(.5); T(b, { d: .1, g: 1, f0: 170, f1: 60, tau: .03 }); T(b, { t: .02, d: .2, g: .6, f0: 880, tau: .045 }); T(b, { t: .09, d: .38, g: .75, f0: 1318, tau: .08 }); T(b, { t: .09, d: .3, g: .22, f0: 2637, tau: .05 }); return done(b); }],
  down: [2, () => { const b = buf(.7); T(b, { d: .5, g: .8, f0: 620, f1: 55, k: .13, tau: .13, fm: 1.37, fi: 3 }); N(b, { d: .3, g: .8, f0: 1500, f1: 260, tau: .06 }); for (let i = 0; i < 6; i++) N(b, { t: r2(.03, .5), d: .025, g: r2(.2, .6), m: 'hp', f0: 3500, tau: .004 }); return done(b, 1.3); }],
  boom: [3, () => { const b = buf(2.1); N(b, { d: .03, g: 1.6, m: 'hp', f0: 1500, tau: .007 }); N(b, { d: .5, g: 2.4, m: 'lp', f0: 2600, f1: 190, tau: .1 }); N(b, { d: .5, g: 2.4, f0: 1500, f1: 330, q: .5, tau: .09 }); T(b, { d: 1, g: 1.6, f0: 118, f1: 27, k: .1, tau: .24 }); N(b, { t: .01, d: 2, g: 1.3, m: 'lp', f0: 720, f1: 65, atk: .02, tau: .46 }); for (let i = 0; i < 14; i++) N(b, { t: r2(.06, 1), d: .05, g: r2(.1, .4), f0: r2(700, 3200), q: 1.5, tau: .009 }); return done(b, 1.7); }],
  hurt: [2, () => { const b = buf(.3); T(b, { d: .2, g: 1.2, f0: 190, f1: 65, tau: .045 }); N(b, { d: .12, g: 1, f0: 950, f1: 300, tau: .028 }); T(b, { t: .01, d: .22, g: .2, f0: 780, f1: 520, tau: .05, fm: 1.01, fi: 1.4 }); return done(b, 1.4); }],
  alarm: [1, () => { const b = buf(1.35); for (let i = 0; i < 3; i++) { T(b, { t: i * .42, d: .3, g: .8, f0: 640, f1: 470, k: .12, tau: .3, atk: .012, sh: 1.8 }); T(b, { t: i * .42, d: .3, g: .25, f0: 1284, f1: 944, k: .12, tau: .2, atk: .012 }); } return done(b, 1, .8); }],
  zero: [1, () => { const b = buf(1.7); T(b, { d: 1.6, g: 1, f0: 55, f1: 340, k: .7, tau: .8, atk: .15, fm: 1.005, fi: 1.6 }); N(b, { d: 1.6, g: .8, f0: 260, f1: 3200, q: 1.6, atk: .5, tau: .7 }); return done(b, 1.2); }],
  land0: [1, () => { const b = buf(1.7); T(b, { d: 1.2, g: 1, f0: 360, f1: 40, k: .3, tau: .5, atk: .04, fm: 1.005, fi: 1.6 }); N(b, { d: 1, g: .7, f0: 2600, f1: 160, q: 1.4, atk: .05, tau: .35 }); T(b, { t: .72, d: .9, g: 1.8, f0: 92, f1: 30, k: .08, tau: .22 }); N(b, { t: .72, d: .5, g: .7, m: 'lp', f0: 700, f1: 90, tau: .12 }); return done(b, 1.3); }],
  well: [1, () => { const b = buf(3.2), n = b.length; let p = 0, q = 0; for (let i = 0; i < n; i++) { const x = i / n, f = 48 + 130 * x * x; p += f / R; q += (5 + 22 * x) / R; b[i] = (Math.sin(TAU * p + 2.4 * Math.sin(TAU * p * .502)) * .8 + Math.sin(TAU * p * 3.01) * .2 * x) * (.62 + .38 * Math.sin(TAU * q)) * Math.min(1, x * 12) * (.5 + .6 * x) * Math.min(1, (1 - x) * 40); } N(b, { d: 3.2, g: .6, f0: 180, f1: 2600, q: 1.8, atk: 2, tau: 9 }); return done(b, 1.2); }],
  beam: [1, () => { const b = buf(2.6); N(b, { d: .05, g: 2, m: 'hp', f0: 1200, tau: .012 }); T(b, { d: 1.8, g: 1.1, f0: 1500, f1: 48, k: .22, tau: .5, fm: 1.503, fi: 4, sh: 1.6 }); T(b, { d: 1.8, g: 2, f0: 95, f1: 24, k: .3, tau: .5 }); N(b, { d: 2.5, g: 1.8, m: 'lp', f0: 5200, f1: 80, tau: .55 }); return done(b, 1.8); }],
  slide: [2, () => { const b = buf(.75); N(b, { d: .72, g: 1, f0: 1500, f1: 420, q: .9, atk: .03, tau: .28 }); N(b, { d: .7, g: .35, f0: 4200, f1: 1800, q: 2, atk: .05, tau: .2 }); T(b, { d: .15, g: .8, f0: 130, f1: 60, tau: .035 }); return done(b); }],
  swing: [2, () => { const b = buf(.26); N(b, { d: .24, g: 1, f0: 520, f1: 2300, q: 1.6, atk: .07, tau: .07 }); return done(b); }],
  slash: [3, () => { const b = buf(.42), u = r2(.93, 1.07); N(b, { d: .3, g: 1.1, f0: 700 * u, f1: 3400, k: .07, q: 1.3, atk: .035, tau: .07 }); T(b, { d: .36, g: .55, f0: 150 * u, f1: 330 * u, k: .05, tau: .09, atk: .02, fm: 3.02, fi: 2.2, sh: 2 }); T(b, { d: .3, g: .22, f0: 900 * u, f1: 2100, k: .06, tau: .06, atk: .03 }); return done(b, 1.3); }],
  slashhit: [2, () => { const b = buf(.4), u = r2(.94, 1.06); N(b, { d: .16, g: 1.6, f0: 4200 * u, f1: 900, q: .8, tau: .03 }); T(b, { d: .3, g: 1, f0: 1250 * u, f1: 140, k: .05, tau: .06, fm: 1.51, fi: 3, sh: 2 }); T(b, { d: .16, g: 1.1, f0: 140, f1: 52, tau: .04 }); return done(b, 1.5); }],
  punch: [2, () => { const b = buf(.3); T(b, { d: .2, g: 1.6, f0: 170, f1: 48, tau: .045 }); N(b, { d: .09, g: 1.3, f0: 1200, f1: 420, tau: .018 }); M(b, { g: .16, f: 1150, tau: .03 }); return done(b, 1.5); }],
  dash: [2, () => { const b = buf(.5); N(b, { d: .48, g: 1.2, f0: 850, f1: 2900, q: .8, atk: .012, tau: .11 }); T(b, { d: .25, g: .8, f0: 150, f1: 62, tau: .06 }); N(b, { d: .4, g: .5, m: 'hp', f0: 5000, atk: .01, tau: .07 }); return done(b, 1.2); }],
  pad: [1, () => { const b = buf(.9); T(b, { d: .8, g: 1, f0: 130, f1: 720, k: .25, tau: .22, atk: .006, fm: 2, fi: 1.8 }); T(b, { d: .3, g: 1.3, f0: 150, f1: 45, tau: .07 }); N(b, { d: .8, g: .6, f0: 600, f1: 3600, q: 1.1, atk: .03, tau: .2 }); return done(b, 1.2); }],
  step: [5, () => { const b = buf(.2), u = r2(.85, 1.18); T(b, { d: .1, g: .7, f0: 125 * u, f1: 62, tau: .02 }); N(b, { d: .06, g: 1.7, f0: 950 * u, f1: 380, q: .8, tau: .012 }); M(b, { t: .004, g: .07, f: 640 * u, n: 5, tau: .03 }); N(b, { t: r2(.03, .05), d: .04, g: .3, f0: 2100 * u, q: 1, tau: .008 }); return done(b); }],
  jump: [2, () => { const b = buf(.24); T(b, { d: .12, g: 1, f0: 110, f1: 190, tau: .03 }); N(b, { d: .2, g: .8, f0: 700, f1: 1700, q: .9, atk: .012, tau: .045 }); return done(b); }],
  land: [2, () => { const b = buf(.4); T(b, { d: .24, g: 1.1, f0: 120, f1: 44, tau: .05 }); N(b, { d: .16, g: 2.2, f0: 800, f1: 240, tau: .03 }); M(b, { t: .004, g: .1, f: 520, tau: .05 }); return done(b, 1.3); }],
  empty: [1, () => { const b = buf(.09); click(b, 0, 1, 3200, .008); return done(b); }],
  draw: [2, () => { const b = buf(.3); N(b, { d: .14, g: .4, f0: 1200, f1: 2700, q: 1.2, atk: .05, tau: .05 }); click(b, .13, 1, 2200); return done(b); }],
  magout: [1, () => { const b = buf(.3); click(b, 0, .8, 2700); N(b, { t: .03, d: .16, g: .5, f0: 2300, f1: 1100, q: 1.3, atk: .02, tau: .05 }); return done(b); }],
  magin: [1, () => { const b = buf(.28); N(b, { d: .08, g: .4, f0: 1100, f1: 2100, q: 1.3, atk: .03, tau: .05 }); click(b, .075, 1.3, 1500, .02); T(b, { t: .075, d: .12, g: .9, f0: 170, f1: 70, tau: .025 }); return done(b); }],
  bolt: [1, () => { const b = buf(.32); click(b, 0, .8, 2100, .015); N(b, { t: .02, d: .09, g: .35, f0: 2600, f1: 1700, q: 1.6, atk: .02, tau: .04 }); click(b, .115, 1.2, 2900, .022); return done(b); }],
  shell: [3, () => { const b = buf(.17), u = r2(.9, 1.12); N(b, { d: .06, g: .4, f0: 1500 * u, f1: 2400, q: 1.4, atk: .02, tau: .03 }); click(b, .05, 1, 1700 * u, .013); return done(b); }],
  cell: [1, () => { const b = buf(.9); click(b, 0, .8, 1300, .02); T(b, { t: .05, d: .8, g: .6, f0: 160, f1: 980, k: .4, tau: .5, atk: .2, fm: 2, fi: 1.2 }); return done(b); }],
  item: [1, () => { const b = buf(.55); [[660, 0], [988, .07], [1319, .14]].forEach(([f, t]) => { T(b, { t, d: .38, g: .8, f0: f, tau: .08, atk: .003 }); T(b, { t, d: .2, g: .2, f0: f * 2, tau: .04 }); }); return done(b, 1, .8); }],
  wave: [1, () => { const b = buf(1.8); for (const [f, t] of [[110, 0], [165, .16], [220, .32]]) { T(b, { t, d: 1.4, g: .8, f0: f, tau: .4, atk: .03, sh: 2.4 }); T(b, { t, d: 1.2, g: .35, f0: f * 2.005, tau: .3, atk: .03 }); } T(b, { d: .6, g: 1.4, f0: 85, f1: 38, tau: .16 }); return done(b, 1.1); }],
  ui: [1, () => { const b = buf(.08); T(b, { d: .07, g: 1, f0: 1250, f1: 1750, tau: .014 }); N(b, { d: .012, g: .4, f0: 4200, tau: .003 }); return done(b, 1, .7); }],
};
const data = {}; let ready = false;
function make(name) { const [n, f] = MAKE[name]; seed = [...name].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7); data[name] = Array.from({ length: n }, f); }
// 画面が固まらないよう、少しずつ作る
const building = (async () => { for (const k in MAKE) { if (!data[k]) make(k); await new Promise(r => setTimeout(r)); } ready = true; })();

let ac, dry, wet, foe, bufs = {}; const vol3 = p => p.map(v => Math.round(v * 2)).join(); const last = {};
function attach(ctx, out, foeOut) { foe = foeOut || out; // 出力先につなぐ。wet は船内の響き
  ac = ctx; dry = ac.createGain(); dry.connect(out); wet = ac.createConvolver(); const g = ac.createGain(); g.gain.value = .22; wet.connect(g); g.connect(out);
  const n = Math.floor(ac.sampleRate * 1.3), ir = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const x = i / n; y += (Math.random() * 2 - 1 - y) * (.55 - .45 * x); d[i] = y * Math.exp(-x * 6.5) * (i < 400 ? i / 400 : 1); } } wet.buffer = ir;
}
// 場所のある音の出口。音量は呼ぶ側で決め、ここでは向きだけを付ける。HRTF は耳の形による聞こえ方の違いで、前後や上下も表す
// HRTF だけだと低い音の左右差が小さいので、side(-1 左〜1 右)で左右差を足す
function spread(p, side) { if (SOUND.speaker) return [p, null]; const q = ac.createStereoPanner(); q.pan.value = side * .6; p.connect(q); return [q, q]; }
function placed(pos) { const p = ac.createPanner(); p.panningModel = SOUND.speaker ? 'equalpower' : 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0; move(p, pos); return p; }
function move(p, pos) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; }
const getBufs = name => { if (!data[name]) make(name); return bufs[name] ??= data[name].map(d => { const b = ac.createBuffer(1, d.length, R); b.copyToChannel(d, 0); return b; }); };
// o: { v: 音量, rate: 高さ, jit: 高さのばらつき, delay: 秒, pos: [x,y,z] 場所, foe: 敵の音か, cut: こもり(Hz), rev: 響き }
function play(name, o = {}) {
  if (!ac || (o.v ?? 1) < .004) return null;
  const t = ac.currentTime, key = o.pos ? name + vol3(o.pos) : name; if (!o.delay) { if (t - (last[key] ?? -1) < .018) return null; if (o.pos && Object.keys(last).length > 400) for (const k in last) if (t - last[k] > 1) delete last[k]; last[key] = t; } // 別の場所の音は同時に鳴らす
  const set = getBufs(name), s = ac.createBufferSource(), g = ac.createGain(); s.buffer = set[Math.floor(Math.random() * set.length)]; s.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.jit ?? .03)); g.gain.value = o.v ?? 1;
  let e = s; if (o.cut && o.cut < 16000) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.cut; e.connect(f); e = f; } e.connect(g);
  if (o.rev !== 0) { const w = ac.createGain(); w.gain.value = o.rev ?? 1; g.connect(w); w.connect(wet); }
  e = g; if (o.pos) { const p = placed(o.pos); e.connect(p); e = spread(p, o.side || 0)[0]; } e.connect(o.foe ? foe : dry);
  s.start(t + (o.delay || 0)); return s;
}
// 鳴り続ける音(敵の駆動音など)。set で場所、音量、こもりを変え、stop で止める
function keep(name, pos) {
  if (!ac) return null; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = placed(pos); s.buffer = getBufs(name)[0]; s.loop = true; s.playbackRate.value = .94 + Math.random() * .12; f.type = 'lowpass'; f.frequency.value = 16000; g.gain.value = 0;
  s.connect(f); f.connect(g); g.connect(p); const [out, pan] = spread(p, 0); out.connect(foe); s.start(0, Math.random() * s.buffer.duration);
  return { set(q, v, cut, side = 0) { move(p, q); const t = ac.currentTime; pan?.pan.setTargetAtTime(side * .6, t, .03); g.gain.setTargetAtTime(v, t, .07); f.frequency.setTargetAtTime(cut, t, .08); }, stop() { const t = ac.currentTime; g.gain.setTargetAtTime(0, t, .05); s.stop(t + .3); s.onended = () => { p.disconnect(); out.disconnect(); }; } };
}
function listen(p, f, u) { const l = ac?.listener; if (!l?.positionX) return; l.positionX.value = p[0]; l.positionY.value = p[1]; l.positionZ.value = p[2]; l.forwardX.value = f[0]; l.forwardY.value = f[1]; l.forwardZ.value = f[2]; l.upX.value = u[0]; l.upY.value = u[1]; l.upZ.value = u[2]; }
globalThis.SOUND = { speaker: false, attach, play, keep, listen, make, data, names: Object.keys(MAKE), building, R, get ready() { return ready; } };
})();
