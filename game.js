'use strict';
// 宇宙FPS BETA。index.html をダブルクリックすると動く。
// Three.js は CDN から読み込むため、起動時にインターネット接続が必要。
(async () => {
const $ = id => document.getElementById(id);
// ───────── フルスクリーン ─────────
// 全画面のときだけ遊べる。ブラウザの決まりで、切り替えには必ず1回押してもらう
const root = document.documentElement, canFs = !!(document.fullscreenEnabled && root.requestFullscreen);
let fsSkip = !canFs, fsHold = false, fsPop = false, fsLost = () => {}; // fsSkip: 全画面にできない環境では、そのまま遊べるようにする
const isFull = () => !!document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches; // F11 も含む
function fsCheck() {
  if (isFull()) fsHold = false; const need = !fsSkip && !fsHold && !isFull(); if ($('fsgate').hidden === !need) return;
  $('fsgate').hidden = !need; $('menu').inert = need; if (need) { fsLost(); $('fs-yes').focus(); } else $('go').focus();
}
const goFull = async () => {
  try { await root.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { console.warn(e); $('fs-msg').textContent = 'フルスクリーンに切り替えられませんでした。F11 キーを押してみてください。'; $('fs-no').hidden = false; fsHold = false; fsCheck(); return; }
  try { await navigator.keyboard?.lock?.(['Escape', 'KeyW', 'KeyN', 'KeyT', 'MetaLeft', 'MetaRight']); } catch {} // Windows キーの押し間違いで試合から離れないようにする。Esc は一時停止に使い(長押しで解除)、Ctrl+W などでタブが閉じないようにする
  fsCheck();
};
$('fs-yes').onclick = goFull;
// ログインや購入の小窓を開くと、ブラウザが全画面を解除する。そのときは確認の画面に戻さず、次にボタンを押したときに全画面へ戻す
addEventListener('fps-popup', () => { fsHold = fsPop = true; });
document.addEventListener('click', e => { if (fsPop) { fsPop = false; return; } if (fsHold && !isFull() && e.target.closest?.('button')) goFull(); });
try { if (sessionStorage.getItem('fps-back')) { sessionStorage.removeItem('fps-back'); fsHold = true; } } catch {} // 小窓を開けず、同じ画面でログインして戻ったとき
$('fs-no').onclick = () => { fsSkip = true; fsCheck(); };
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) navigator.keyboard?.unlock?.(); fsCheck(); });
addEventListener('resize', fsCheck); matchMedia('(display-mode: fullscreen)').addEventListener('change', fsCheck);
$('fsgate').hidden = true; fsCheck();
let THREE, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, GLTFLoader;
try {
  THREE = await import('three');
  ({ EffectComposer } = await import('three/addons/postprocessing/EffectComposer.js'));
  ({ RenderPass } = await import('three/addons/postprocessing/RenderPass.js'));
  ({ UnrealBloomPass } = await import('three/addons/postprocessing/UnrealBloomPass.js'));
  ({ GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'));
  ({ OutputPass } = await import('three/addons/postprocessing/OutputPass.js'));
} catch (e) {
  console.error(e);
  fsSkip = true; fsCheck(); $('go').textContent = '読み込み失敗';
  $('lead').textContent = '3D部品を読み込めませんでした。インターネット接続を確認して、ページを開き直してください。';
  return;
}

// ───────── 調整用の数値(ここを変えると遊び心地が変わる)─────────
const CFG = {
  walk: 6.6, sprint: 10.2, crouch: 3.6, slide: 15, slideTime: .75,
  accelGround: 75, accelAir: 20, jump: 6.2, boost: 6.8, dashSpeed: 17,
  hp: 100, regenDelay: 4, regen: 40,
  gravLow: 7, lowTime: 30, zeroTime: 13,   // 低重力の強さ、低重力と無重力それぞれの秒数
  zeroSpeed: 16, zeroBoost: 23, zeroAccel: 62, zeroBrake: 1.5, zeroDash: 27, // 無重力: ふつうの速さ、Shift 長押しの速さ、加速、手を離したときの止まりやすさ、ダッシュの初速
  underY: -.9, underGrace: 1.5, underDmg: 20, // 無重力中の床下: 判定の高さ、ダメージまでの秒数、0.5秒ごとのダメージ
  bladeRun: 1.3, bladeFly: 1.2, bladeDash: 1.15, bladeReach: 2.6, bladeLunge: 4.5, bladeWide: .75, // ブレードを持っている間の走る速さ、無重力の速さ、ダッシュの倍率、刃の届く距離、踏み込む距離、照準の線から横に外れてよい距離
  streak: 8,                               // 軌道砲がもらえる連続撃墜数
};
const WEAPONS = [
  { name: 'アサルトライフル', mag: 30, reserve: Infinity, dmg: 27, rate: .085, spread: .022, pellets: 1, reload: 1.5, kick: .011, color: 0x6fe3ff, auto: true, zoom: 27, adsY: -.118 },
  { name: 'ショットガン', mag: 6, reserve: Infinity, dmg: 30, rate: .7, spread: .06, pellets: 9, reload: 1.8, kick: .06, color: 0xffb347, auto: false, zoom: 14, adsY: -.105 },
  { name: 'プラズマランチャー', mag: 3, reserve: 6, dmg: 320, rate: .8, spread: 0, pellets: 0, reload: 2, kick: .08, color: 0x8dff7a, auto: false, zoom: 18, adsY: -.15 },
  { name: 'プラズマブレード', mag: Infinity, reserve: Infinity, dmg: 200, pvp: 60, rate: .5, reload: 1, kick: 0, color: 0xff4fc4, auto: true, zoom: 0, adsY: 0, blade: true },
];
const blade = () => WEAPONS[G.weapon].blade, ads = () => mouse.r && !blade(); // ブレードはのぞき込まない
const ENEMY = {
  soldier:{ hp: 100, r: .75, speed: 5.6, score: 100, range: 15, rate: 1.5, burst: 4, dmg: 7,  bolt: 48, color: 0xff5a36 },
  drone:  { hp: 70,  r: .85, speed: 7,   score: 80,  range: 15, rate: 1.8, burst: 1, dmg: 11, bolt: 30, color: 0xff4a3a },
  chaser: { hp: 45,  r: .7,  speed: 11,  score: 80,  range: 0,  rate: 0,   burst: 0, dmg: 45, bolt: 0,  color: 0xffa12e },
  heavy:  { hp: 520, r: 1.5, speed: 4,   score: 300, range: 20, rate: 2.6, burst: 5, dmg: 10, bolt: 32, color: 0xc65bff },
  boss:   { hp: 3600,r: 3.2, speed: 4.5, score: 2500,range: 24, rate: 2.0, burst: 9, dmg: 11, bolt: 30, color: 0xff2d6b },
};

// ───────── Blender で作った素材の読み込み ─────────
// 素材の元データは blender フォルダ。assets/*.js は blender/pack.py が書き出す
const MODELS = ['rifle', 'shotgun', 'launcher', 'blade', 'soldier', 'drone', 'chaser', 'heavy', 'boss', 'rock0', 'rock1', 'rock2', 'stage'];
const IMAGES = ['sky', 'stage_ao', 'stage_light', 'surf_color', 'surf_orm', 'surf_normal'];
const models = {}, images = {};
// blender/pack.py の pack_model で小さくしたモデルを、元の GLB に戻す
async function unpackModel(z) {
  const u = new Uint8Array(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const n = new DataView(u.buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + n))), T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const bin = new ArrayBuffer(Math.ceil(h.size / 4) * 4); let p = 4 + n;
  for (const [off, count, c, type, step] of h.acc) {
    const o = new T[type](bin, off, count * c);
    for (let d = 0; d < c; d++, p += count * 3) for (let i = 0, v = 0; i < count; i++) { const e = u[p + i] | u[p + count + i] << 8 | u[p + count * 2 + i] << 16; v += e & 1 ? -(e + 1 >> 1) : e >> 1; o[i * c + d] = step ? v * step : v; }
  }
  for (const [off, len] of h.raw) { new Uint8Array(bin, off, len).set(u.subarray(p, p + len)); p += len; }
  let js = new TextEncoder().encode(JSON.stringify(h.gltf)); const jl = Math.ceil(js.length / 4) * 4, g = new Uint8Array(28 + jl + bin.byteLength), w = new DataView(g.buffer);
  g.fill(32, 20, 20 + jl); g.set(js, 20); g.set(new Uint8Array(bin), 28 + jl);
  [0x46546C67, 2, g.length, jl, 0x4E4F534A].forEach((x, i) => w.setUint32(i * 4, x, true)); w.setUint32(20 + jl, bin.byteLength, true); w.setUint32(24 + jl, 0x004E4942, true);
  return g.buffer;
}
try {
  let done = 0; const all = [...MODELS, ...IMAGES]; window.ASSETS = {};
  await Promise.all(all.map(async n => {
    await new Promise((ok, ng) => { const t = document.createElement('script'); t.src = `assets/${n}.js`; t.onload = ok; t.onerror = () => ng(new Error('assets/' + n + '.js がありません')); document.head.append(t); });
    const d = window.ASSETS[n]; delete window.ASSETS[n];
    if (IMAGES.includes(n)) { const im = new Image(); im.src = 'data:image/jpeg;base64,' + d; await im.decode(); const t = images[n] = new THREE.Texture(im); t.flipY = false; t.needsUpdate = true; }
    else { const b = Uint8Array.from(atob(d), c => c.charCodeAt(0)); models[n] = (await new GLTFLoader().parseAsync(await unpackModel(b), '')).scene; }
    $('go').textContent = `読み込み中 ${Math.round(++done / all.length * 100)}%`;
  }));
} catch (e) {
  console.error(e); fsSkip = true; fsCheck(); $('go').textContent = '読み込み失敗'; $('lead').textContent = 'モデルを読み込めませんでした。assets フォルダが index.html と同じ場所にあるか確認してください。'; return;
}

// ───────── 設定 ─────────
// deg は「感度1のとき、マウス1カウントで視点が回る角度」。振り向き距離(cm/360°)= 360 × 2.54 ÷(DPI × 感度 × deg)
// 2026年12月に複数の感度変換サイトの公開値を照合。ref は、サイトによって扱いが分かれる参考値
const GAMES = {
  cod:      { name: 'Call of Duty / Warzone', deg: .0066, val: 5 },
  apex:     { name: 'Apex Legends', deg: .022, val: 1.5 },
  valorant: { name: 'VALORANT', deg: .07, val: .4 },
  cs2:      { name: 'Counter-Strike 2', deg: .022, val: 1.5 },
  ow2:      { name: 'オーバーウォッチ 2', deg: .0066, val: 5 },
  destiny2: { name: 'Destiny 2', deg: .0066, val: 5 },
  titanfall2: { name: 'Titanfall 2', deg: .022, val: 1.5 },
  fortnite: { name: 'フォートナイト(X軸感度 %)', deg: .005555, val: 6, ref: true },
  r6s:      { name: 'レインボーシックス シージ', deg: .00572957795, val: 6, ref: true },
  cm:       { name: 'その他(振り向き距離 cm で指定)', deg: 0, val: 35 },
};
const PRESETS = {
  low:    { scale: .75, shadow: 1, aa: 0, bloom: false, rocks: 12 },
  mid:    { scale: 1, shadow: 2, aa: 2, bloom: true, rocks: 24 },
  high:   { scale: 1, shadow: 2, aa: 4, bloom: true, rocks: 40 },
  ultra:  { scale: 1.5, shadow: 3, aa: 8, bloom: true, rocks: 60 },
};
// 視野角の数え方。base: h=横(16:9)、h43=横(4:3)、v=縦。S.fov には横(16:9)に直した角度を入れる
const FOVS = {
  raw:      { name: '横の角度で指定(16:9)', base: 'h', lo: 60, hi: 125, def: 100 },
  cod:      { name: 'Call of Duty / Warzone', base: 'h', lo: 60, hi: 120, def: 80 },
  apex:     { name: 'Apex Legends', base: 'h43', lo: 70, hi: 110, def: 90, ref: true },
  valorant: { name: 'VALORANT', base: 'h', lo: 103, hi: 103, def: 103 },
  cs2:      { name: 'Counter-Strike 2', base: 'h43', lo: 90, hi: 90, def: 90 },
  ow2:      { name: 'オーバーウォッチ 2', base: 'h', lo: 80, hi: 103, def: 103 },
  destiny2: { name: 'Destiny 2', base: 'h', lo: 55, hi: 105, def: 85 },
  titanfall2: { name: 'Titanfall 2', base: 'h43', lo: 70, hi: 110, def: 90, ref: true },
  fortnite: { name: 'フォートナイト', base: 'h', lo: 80, hi: 80, def: 80, ref: true },
  r6s:      { name: 'レインボーシックス シージ', base: 'v', lo: 60, hi: 90, def: 60 },
};
const FOV_K = { h: 1, h43: 4 / 3, v: 16 / 9 }, RAD = Math.PI / 360;
const fovToH = (g, v) => 2 * Math.atan(Math.tan(v * RAD) * FOV_K[FOVS[g].base]) / RAD / 2, fovFromH = (g, h) => 2 * Math.atan(Math.tan(h * RAD) / FOV_K[FOVS[g].base]) / RAD / 2;
const S = Object.assign({ fgame: 'raw', game: 'cod', val: 5, dpi: 800, trim: 1, ads: 1, fov: 100, preset: 'high', fps: false, vol: .5, foe: 1, ear: 'hp', sview: false, dnum: true, adsT: false, crT: false, bind: {} }, PRESETS.high);
// 設定は localStorage と IndexedDB の両方に書く。前者は書き込みが遅れるため、ブラウザーが強制終了すると消えることがある
const SDEF = JSON.parse(JSON.stringify(S)), idb = (mode, f) => new Promise(ok => { setTimeout(ok, 800, null); try { const q = indexedDB.open('spacefps', 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onerror = q.onblocked = () => ok(null); q.onsuccess = () => { try { const b = q.result, z = f(b.transaction('s', mode, { durability: 'strict' }).objectStore('s')); z.onsuccess = () => { ok(z.result); b.close(); }; z.onerror = () => { ok(null); b.close(); }; } catch { ok(null); } }; } catch { ok(null); } });
try { const a = JSON.parse(localStorage.getItem('spacefps.settings') || 'null'); let b = null; try { b = JSON.parse(await idb('readonly', s => s.get('settings')) || 'null'); } catch {} if (a) Object.assign(S, a, { at: a.at || 1 }); if (b && (b.at || 0) > (S.at || 0)) Object.assign(S, b); } catch {} // at: 最後に変えた時刻。一度も変えていなければ無い
if (!GAMES[S.game]) S.game = 'cod';
if (!FOVS[S.fgame]) S.fgame = 'raw';
if (!(S.fval > 0)) S.fval = +fovFromH(S.fgame, S.fov).toFixed(1); S.fov = fovToH(S.fgame, S.fval);
if (!S.bind || typeof S.bind !== 'object') S.bind = {};
// ───────── 照準 ─────────
// m: 'p' 部品で作る / 'd' 点で描く。px は 25×25 マスの色番号(0 は空き、1 は選んだ色、2〜8 は XPAL)
const XN = 25, XPAL = ['', '', '#ffffff', '#ff4a4a', '#ffb347', '#ffe94a', '#3dff7a', '#3fd8ff', '#ff5df2'];
const XDEF = { m: 'p', c: '#e9fbff', o: 1, ll: 8, lw: 8, t: 2, g: 5, up: 1, dn: 1, lf: 1, rt: 1, r: 0, ol: 1, dot: 0, cr: 0, ct: 2, dyn: 1, ps: 2, px: '' };
const XLIM = { o: [.1, 1], ll: [0, 40], lw: [0, 40], t: [1, 10], g: [0, 40], up: [0, 1], dn: [0, 1], lf: [0, 1], rt: [0, 1], r: [0, 90], ol: [0, 3], dot: [0, 16], cr: [0, 50], ct: [1, 8], dyn: [0, 1], ps: [1, 5] };
function cleanCross(x) { // 保存や友達のコードから来た値を、使える範囲に直す
  const q = { ...XDEF }; if (!x || typeof x !== 'object') return q; q.m = x.m === 'd' ? 'd' : 'p'; if (/^#[0-9a-f]{6}$/i.test(x.c)) q.c = x.c;
  for (const k in XLIM) if (Number.isFinite(x[k])) q[k] = Math.min(XLIM[k][1], Math.max(XLIM[k][0], x[k])); if (typeof x.px === 'string' && x.px.length === XN * XN && /^[0-8]+$/.test(x.px)) q.px = x.px; return q;
}
if (!S.x) S.x = { c: S.xcol, ll: S.xsize, lw: S.xsize, dot: S.xdot ? 3 : 0 }; S.x = cleanCross(S.x); delete S.xcol; delete S.xsize; delete S.xdot;
function drawCross(cv, x, extra = 0, zoom = 1) { // 真ん中に描く。extra: 撃ったときなどの広がり
  const w = cv.clientWidth || 260, k = Math.max(1, window.devicePixelRatio || 1), n = Math.round(w * k); if (cv.width !== n) cv.width = cv.height = n;
  const c = cv.getContext('2d'), z = k * zoom, mid = Math.round(n / 2), R = []; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, n, n); c.globalAlpha = 1; const px = v => Math.round(v * z);
  if (x.m === 'd') { const s = Math.max(1, px(x.ps)), o = mid - Math.floor(XN * s / 2); for (let i = 0; i < x.px.length; i++) { const q = +x.px[i]; if (q) R.push([o + i % XN * s, o + Math.floor(i / XN) * s, s, s, q === 1 ? x.c : XPAL[q]]); } }
  else {
    const t = Math.max(1, px(x.t)), h = Math.floor(t / 2), g = px(x.g + (x.dyn ? extra : 0)), v = px(x.ll), l = px(x.lw), d = px(x.dot), e = t % 2;
    if (v) { if (x.up) R.push([-h, -g - v, t, v, x.c]); if (x.dn) R.push([-h, g + e, t, v, x.c]); } if (l) { if (x.lf) R.push([-g - l, -h, l, t, x.c]); if (x.rt) R.push([g + e, -h, l, t, x.c]); }
    c.translate(mid, mid); if (x.r) c.rotate(x.r * Math.PI / 180); if (d) R.push([-Math.floor(d / 2), -Math.floor(d / 2), d, d, x.c]);
  }
  const ol = x.ol ? Math.max(1, px(x.ol)) : 0, ring = x.m === 'p' && x.cr > 0; c.fillStyle = c.strokeStyle = '#000';
  if (ol) { for (const q of R) c.fillRect(q[0] - ol, q[1] - ol, q[2] + ol * 2, q[3] + ol * 2); if (ring) { c.lineWidth = px(x.ct) + ol * 2; c.beginPath(); c.arc(0, 0, px(x.cr + (x.dyn ? extra : 0)), 0, 7); c.stroke(); } }
  if (ring) { c.strokeStyle = x.c; c.lineWidth = Math.max(1, px(x.ct)); c.beginPath(); c.arc(0, 0, px(x.cr + (x.dyn ? extra : 0)), 0, 7); c.stroke(); }
  for (const q of R) { c.fillStyle = q[4]; c.fillRect(q[0], q[1], q[2], q[3]); }
}
const crossCode = x => { const { px, ...o } = x; if (x.m === 'd') o.p = px.replace(/(.)\1{2,}/g, (m, a) => 'abcdefghi'[a] + m.length + '.'); return 'XH1-' + btoa(JSON.stringify(o)); };
function readCross(t) { // 壊れたコードなら null
  try { t = t.trim(); if (!t.startsWith('XH1-') || t.length > 4000) return null; const o = JSON.parse(atob(t.slice(4))); if (typeof o.p === 'string') o.px = o.p.replace(/([a-i])(\d{1,3})\./g, (m, a, n) => String('abcdefghi'.indexOf(a)).repeat(Math.min(+n, XN * XN))); return cleanCross(o); } catch { return null; }
}
let idbT = 0, confT = 0;
const saveSettings = (keep) => { if (!keep) S.at = Date.now(); const t = JSON.stringify(S); try { localStorage.setItem('spacefps.settings', t); } catch {} clearTimeout(idbT); idbT = setTimeout(() => idb('readwrite', s => s.put(JSON.stringify(S), 'settings')), 250); if (!keep) { clearTimeout(confT); confT = setTimeout(pushConf, 2500); } };
// ログイン中は、設定をアカウントにも残す。ブラウザーのデータが消えても、ログインすれば戻る
function pushConf() { clearTimeout(confT); confT = 0; if (NET.auth.me.on && S.at) NET.auth.conf(JSON.stringify(S)).then(() => store.set('conf', S.at)).catch(() => {}); }
addEventListener('pagehide', () => { if (confT) pushConf(); });
async function syncConf() { // このブラウザーに設定が無ければアカウントから戻し、あればアカウントに残す
  if (!NET.auth.me.on) return; if (S.at) { if (store.get('conf', 0) !== S.at) pushConf(); return; }
  let o; try { o = JSON.parse((await NET.auth.conf()).conf || 'null'); } catch { return; } if (!o || typeof o !== 'object' || S.at) return;
  for (const k in SDEF) if (k !== 'bind' && typeof o[k] === typeof SDEF[k] && (typeof o[k] !== 'number' || Number.isFinite(o[k]))) S[k] = o[k];
  if (o.fval > 0) S.fval = +o.fval; if (!GAMES[S.game]) S.game = 'cod'; if (!FOVS[S.fgame]) S.fgame = 'raw'; S.fov = fovToH(S.fgame, S.fval); if (o.x && typeof o.x === 'object') S.x = cleanCross(o.x);
  S.bind = {}; for (const k in ACTIONS) if (/^[A-Za-z0-9]{1,20}$/.test(o.bind?.[k])) S.bind[k] = o.bind[k];
  S.at = +o.at || 1; store.set('conf', S.at); saveSettings(true); volume = S.vol; setVolume(); fovRange(); applyGraphics(); showSettings(); $('n-msg').textContent = '保存していた設定を戻しました。';
}
const degPerCount = () => S.game === 'cm' ? 360 * 2.54 / (S.dpi * S.val) : S.val * GAMES[S.game].deg; // 1カウントあたりの角度
const cm360 = () => 360 * 2.54 / (S.dpi * degPerCount());
const vfov = () => 2 * Math.atan(Math.tan(S.fov * Math.PI / 360) * 9 / 16) * 180 / Math.PI; // 横の視野角(16:9)を縦に直す
const tanHalf = d => Math.tan(d * Math.PI / 360);

// ───────── 描画の準備 ─────────
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(78, 1, .05, 1500);
camera.rotation.order = 'YXZ';
scene.add(camera);
const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .55, .5, .95);
composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() {
  const w = innerWidth || 1, h = innerHeight || 1;
  const pr = Math.min(devicePixelRatio, 2) * S.scale;
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const UP = V(0, 1, 0);

// ───────── 宇宙(星雲・星・惑星)─────────
const SUN = V(.55, .62, .4).normalize();
images.sky.colorSpace = THREE.SRGBColorSpace; images.sky.flipY = true; images.sky.anisotropy = 4;
images.sky.wrapS = THREE.RepeatWrapping;
const skyMat = new THREE.ShaderMaterial({ // 全天球の絵を向きから直接引く(継ぎ目を出さない)
  side: THREE.BackSide, depthWrite: false, uniforms: { map: { value: images.sky } },
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform sampler2D map;void main(){vec3 p=normalize(d);
    vec2 u=vec2(atan(p.z,p.x)*.15915494+.5,asin(clamp(p.y,-1.,1.))*.31830989+.5);
    vec2 dx=dFdx(u),dy=dFdy(u);dx.x=fract(dx.x+.5)-.5;dy.x=fract(dy.x+.5)-.5;
    vec3 c=textureGrad(map,u,dx,dy).rgb;gl_FragColor=vec4(c*.8+pow(c,vec3(9.))*3.,1.);}`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 32), skyMat);
sky.renderOrder = -1; scene.add(sky);
const makeEnv = () => { // 金属に映り込む環境。映像が止まって復旧したときにも作り直す
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(7), new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 14, 11) }));
  lamp.position.copy(SUN).multiplyScalar(40); s.add(lamp);
  const fill = new THREE.Mesh(new THREE.SphereGeometry(16), new THREE.MeshBasicMaterial({ color: new THREE.Color(.75, .5, .32) })); fill.position.set(-22, 5, -32); s.add(fill); // 惑星の照り返し
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, .02).texture; pm.dispose();
};
makeEnv();
const sun = new THREE.DirectionalLight(0xfff0dc, 3.5);
sun.position.copy(SUN).multiplyScalar(90); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 10, far: 190 });
sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
scene.add(sun, new THREE.HemisphereLight(0x9dbce0, 0x5a4030, .8));

// ───────── ステージ ─────────
// 下の box / platform / pad は当たり判定。見た目は Blender の stage が受け持つので、
// 配置を変えたら blender/layout.json を書き出し直して stage.py を動かす
const M = {
  dark: new THREE.MeshStandardMaterial({ color: 0x23282f, roughness: .45, metalness: .8 }),
};
const solids = [], pads = [];
function box(x, y, z, w, h, d, mat, solid = true) { // x,z は中心、y は底面
  if (solid) solids.push({ min: V(x - w / 2, y, z - d / 2), max: V(x + w / 2, y + h, z + d / 2) });
}
function platform(x, y, z, w, d) { box(x, y - 1, z, w, 1, d); } // y は上面
function pad(x, y, z, power) { pads.push({ x, y, z, power }); }
const GLOW = { glowA: [2.4, 1.2, .38], glowB: [.4, 1.8, 2.6] };
{
  const { surf_color: map, surf_orm: orm, surf_normal: nrm, stage_ao: ao, stage_light: li } = images;
  for (const t of [map, orm, nrm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  map.colorSpace = li.colorSpace = THREE.SRGBColorSpace; ao.channel = li.channel = 1; ao.anisotropy = li.anisotropy = 4;
  models.stage.traverse(o => {
    if (!o.isMesh) return; const m = o.material;
    if (GLOW[m.name]) { o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(...GLOW[m.name]) }); return; }
    o.castShadow = o.receiveShadow = true;
    o.material = new THREE.MeshStandardMaterial({ color: m.color.clone().multiplyScalar(1.5), metalness: m.metalness, roughness: Math.min(1, m.roughness * 1.35), map, roughnessMap: orm, normalMap: nrm, aoMap: ao, aoMapIntensity: 1, lightMap: li, lightMapIntensity: 4 * Math.PI });
  });
  scene.add(models.stage);
}
platform(0, 0, 0, 64, 64);
// 中央の管制塔
box(0, 0, 0, 9, 4.5, 9); box(0, 4.5, 0, 11, .5, 11);
box(0, 5, 0, 1.4, 9, 1.4); box(0, 14, 0, .5, 3, .5, false);
for (const s of [-1, 1]) { box(s * 4.54, 2, 0, .06, .25, 7, false); box(0, 2, s * 4.54, 7, .25, .06, false); }
// 四隅の高台と階段
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  box(sx * 24, 0, sz * 24, 12, 3.2, 12);
  for (let i = 0; i < 7; i++) box(sx * (17.4 - i * .8 + 0), 0, sz * 26, .8, 3.2 - (i + 1) * .4, 4);
  box(sx * 28, 3.2, sz * 24, .5, 1.1, 8);
  box(sx * 24, 1.6, sz * 17.96, 9, .2, .06, false);
}
// 壁と箱
for (const s of [-1, 1]) {
  box(s * 14, 0, 0, 1, 2.6, 9); box(0, 0, s * 15, 9, 2.6, 1);
  box(s * 25, 0, 4, 3, 2.4, 3); box(s * 25, 2.4, 4.4, 2, 1.4, 2); box(s * 25, 0, -5, 2.4, 1.3, 4);
  box(8, 0, s * 9.5, 2.2, 1.4, 2.2); box(-8, 0, s * 9.5, 2.2, 2.2, 2.2);
  box(s * 5, 0, s * 25, 5, 1.3, 2); box(s * -6, 0, s * 27, 2, 2, 2);
}
// 周りに浮かぶ足場とジャンプ台
for (const [x, z] of [[46, 0], [-46, 0], [0, 46], [0, -46]]) {
  platform(x, 5, z, 14, 14);
  box(x + (x ? 0 : 4), 5, z + (z ? 0 : 4), 2.4, 1.6, 2.4);
}
for (const s of [-1, 1]) { pad(s * 29.5, 0, 0, 14); pad(0, 0, s * 29.5, 14); }
// 漂う岩
const rocks = [];
for (let i = 0; i < 60; i++) {
  const m = models['rock' + i % 3].clone(), a = rand(Math.PI * 2), d = rand(85, 240);
  m.position.set(Math.cos(a) * d, rand(-60, 70), Math.sin(a) * d); m.rotation.set(rand(6), rand(6), rand(6));
  m.scale.setScalar(rand(2, 11)); m.userData.spin = V().randomDirection().multiplyScalar(rand(.02, .12));
  scene.add(m); rocks.push(m);
}

// ───────── 当たり判定 ─────────
function rayBoxes(o, d, max) { // 最も近い壁までの距離
  let best = max;
  for (const b of solids) {
    let t0 = 0, t1 = best, ok = true;
    for (const k of ['x', 'y', 'z']) {
      if (Math.abs(d[k]) < 1e-8) { if (o[k] < b.min[k] || o[k] > b.max[k]) { ok = false; break; } continue; }
      let a = (b.min[k] - o[k]) / d[k], c = (b.max[k] - o[k]) / d[k]; if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 < best) best = t0;
  }
  return best;
}
function raySphere(o, d, c, r) {
  const x = o.x - c.x, y = o.y - c.y, z = o.z - c.z, b = x * d.x + y * d.y + z * d.z, q = x * x + y * y + z * z - r * r;
  if (q <= 0) return 0;
  const s = b * b - q; if (s < 0 || b > 0) return Infinity; return -b - Math.sqrt(s);
}
function pushOut(p, r) { // 球を壁の外へ出す
  for (const b of solids) {
    const cx = clamp(p.x, b.min.x, b.max.x), cy = clamp(p.y, b.min.y, b.max.y), cz = clamp(p.z, b.min.z, b.max.z);
    const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz, q = dx * dx + dy * dy + dz * dz;
    if (q >= r * r) continue;
    if (q < 1e-8) { p.y = b.max.y + r; continue; }
    const l = Math.sqrt(q), k = (r - l) / l; p.x += dx * k; p.y += dy * k; p.z += dz * k;
  }
}
const tmpD = V();
function canSee(a, b) { tmpD.subVectors(b, a); const l = tmpD.length(); tmpD.divideScalar(l || 1); return rayBoxes(a, tmpD, l) >= l - .01; }

// ───────── 音(波形は sound.js が作る)─────────
const store = { get: (k, d) => { try { return +(localStorage.getItem('spacefps.' + k) ?? d); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('spacefps.' + k, v); } catch {} } };
let ac, master, foeBus;
let volume = S.vol;
function setVolume() { if (!ac) return; master.gain.value = volume; foeBus.gain.value = volume * S.foe; SOUND.speaker = S.ear === 'sp'; }
function initAudio() {
  if (ac) { ac.resume(); return; }
  try { ac = new AudioContext(); } catch { return; }
  master = ac.createGain(); foeBus = ac.createGain(); setVolume();
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .14; master.connect(comp); comp.connect(ac.destination);
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -5; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .1; foeBus.connect(lim); lim.connect(ac.destination); SOUND.attach(ac, master, foeBus); // 敵の音は、自分の銃声につられて小さくならないよう別の通り道にする
  for (const [f, v] of [[55, .05], [82.6, .03], [110.4, .018]]) { // 低い環境音
    const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
    o.type = 'triangle'; o.frequency.value = f; g.gain.value = v; l.frequency.value = rand(.05, .13); lg.gain.value = v * .6;
    l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(master); o.start(); l.start();
  }
}
const play = (n, v = 1, o) => SOUND.play(n, { v, ...o });
const sndD = V(), sndF = V(), sndU = V(), ears = []; // ears: 画面に向きを出す音
// 場所のある音の聞こえ方。遠いほど小さくこもり、壁のむこうはさらにこもる。真後ろも少しこもらせて、前と区別しやすくする
function heard(p, ref) {
  sndD.copy(p).sub(camera.position); const d = sndD.length(), open = d < 1.2 || canSee(p, camera.position), back = d > .5 ? clamp(-sndD.dot(camera.getWorldDirection(sndF)) / d, 0, 1) : 0;
  const m = camera.matrixWorld.elements, side = d > .3 ? (sndD.x * m[0] + sndD.y * m[1] + sndD.z * m[2]) / d : 0;
  return { d, open, side, v: (open ? 1 : .62) / (1 + (d / ref) ** 1.5), cut: Math.max(450, 20000 * Math.exp(-d / 45) * (open ? 1 : .11) * (1 - back * (S.ear === 'sp' ? .72 : .45))) };
}
function at(n, p, v = 1, { ref = 20, ...o } = {}) {
  if (!ac) return null; const h = heard(p, ref); if (o.foe && !o.unseen && S.sview && h.v * v > .035) ears.push({ p: p.clone(), t: .8, v: clamp(h.v * v * 1.6, .25, 1), c: o.kind || '#fff' });
  return SOUND.play(n, { v: v * h.v, pos: arr(p), side: h.side, cut: h.cut, rev: clamp(.35 + h.d / 28, .35, 1.6), ...o });
}
const HUM = { drone: ['hdrone', .5, 8], chaser: ['hchaser', .75, 11], heavy: ['hheavy', .8, 13], boss: ['hboss', 1, 20], jet: ['jet', .6, 9] }, hums = new Map();
function updateHums(on) { // 近い順に8体まで、駆動音を鳴らし続ける。無重力では歩兵や対戦相手も、動くとスラスターの音が出る
  if (!ac) return; const l = [];
  if (on) for (const e of enemies) { if (!e.m.visible || (e.net && !e.alive)) continue; const k = e.type === 'soldier' ? G.zero && (e.hv || 0) > 2 ? 'jet' : '' : e.type; if (HUM[k]) l.push([e, k, e.m.position.distanceTo(camera.position)]); }
  l.sort((a, b) => a[2] - b[2]); const live = new Set();
  for (const [e, k, d] of l.slice(0, 8)) { if (d > 60) break; const [n, v, ref] = HUM[k]; let h = hums.get(e); if (h && h.k !== k) { h.s.stop(); h = null; } if (!h) hums.set(e, h = { k, s: SOUND.keep(n, arr(e.m.position)), q: 0 }); live.add(e); if (time >= h.q || time < h.q - 1) { h.q = time + .08; h.h = heard(e.m.position, ref); } h.s.set(arr(e.m.position), v * h.h.v * (e.net && mate(e.net) ? .3 : 1) * (k === 'jet' ? clamp(e.hv / 14, .25, 1) : 1), h.h.cut, h.h.side); }
  for (const [e, h] of hums) if (!live.has(e)) { h.s.stop(); hums.delete(e); }
}
function updateListener() { camera.updateMatrixWorld(); const m = camera.matrixWorld.elements; SOUND.listen([m[12], m[13], m[14]], [-m[8], -m[9], -m[10]], [m[4], m[5], m[6]]); }
const safe = f => (...a) => { try { return f(...a); } catch (e) { console.error('音を鳴らせません', e); } }; // 音の失敗でゲームを止めない
const GUNS = ['rifle', 'shotgun', 'launcher']; let reloadSnd = [];
const stopReload = () => { for (const s of reloadSnd) try { s?.stop(); } catch {} reloadSnd = []; };
const SFX = {
  shot: [() => play('rifle', .5), () => { play('shotgun', .85); play('pump', .34, { delay: .32 }); }, () => play('launcher', .8)],
  foeShot: (i, p, m) => at(GUNS[i] || 'rifle', p, (i ? 1 : .8) * (m ? .5 : 1), { ref: 26, foe: !m, unseen: true }),
  impact: p => at('impact', p, .3, { jit: .15 }),
  hit: () => play('hit', .34, { rev: 0 }), head: () => play('head', .36, { rev: .3 }), kill: () => play('kill', .42, { rev: .3 }), down: p => at('down', p, .7),
  boom: (p, z) => at('boom', p, Math.min(1.15, .6 + z * .2), { ref: 30, rate: clamp(1.25 - z * .13, .7, 1.2) }),
  hurt: () => play('hurt', .55, { rev: 0 }), enemy: (p, r) => at('enemy', p, .75, { rate: r, ref: 24, foe: true, unseen: true }),
  alarm: p => p ? at('alarm', p, .7, { ref: 35 }) : play('alarm', .28), grav: on => play(on ? 'zero' : 'land0', .6), well: p => at('well', p, .9, { jit: 0 }), beam: p => at('beam', p, 1.2, { ref: 45 }),
  slide: () => play('slide', .4), swing: () => play('swing', .4), slash: () => play('slash', .55), slashHit: () => play('slashhit', .75), foeSlash: (p, m) => at('slash', p, m ? .4 : .9, { ref: 14, foe: !m, kind: '#ff4fc4' }), punch: () => play('punch', .7), dash: () => play('dash', .4), pad: () => play('pad', .5),
  step: v => play('step', v * .7, { jit: .08, rev: .5 }), foeStep: (p, v) => at('foestep', p, v, { jit: .08, ref: 10, foe: true, kind: '#7deeff' }), foeLand: (p, v) => at('land', p, v, { ref: 12, foe: true, kind: '#7deeff' }), foeJump: (p, v) => at('dash', p, v, { ref: 10, foe: true, kind: '#7deeff', rate: 1.25 }), foeReload: (p, v) => ['magout', 'magin', 'bolt'].forEach((n, i) => at(n, p, v, { ref: 8, foe: true, kind: '#7deeff', delay: [.1, .85, 1.25][i] })), jump: () => play('jump', .24), land: v => play('land', v),
  empty: () => play('empty', .4), draw: () => play('draw', .36), item: () => play('item', .4), wave: () => play('wave', .42), ui: () => play('ui', .25, { rev: 0, jit: 0 }),
  reload: (i, d) => { stopReload(); reloadSnd = (i === 1 ? [['shell', .12], ['shell', .3], ['shell', .48], ['shell', .64], ['pump', .8]] : i === 2 ? [['magout', .08], ['cell', .4], ['magin', .82]] : [['magout', .1], ['magin', .55], ['bolt', .8]]).map(([n, k]) => play(n, .42, { delay: d * k, rev: .4 })); },
};
for (const k in SFX) SFX[k] = Array.isArray(SFX[k]) ? SFX[k].map(safe) : safe(SFX[k]);
const near = p => clamp(1 - p.distanceTo(pl.pos) / 75, .08, 1);

// ───────── エフェクト ─────────
const PMAX = 900, parts = [];
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), PMAX);
pMesh.frustumCulled = false; pMesh.count = 0; pMesh.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(pMesh);
function burst(p, color, n, speed, size, life) {
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    if (parts.length >= PMAX) parts.shift();
    parts.push({ p: p.clone(), v: V().randomDirection().multiplyScalar(speed * rand(.25, 1)), s: size * rand(.5, 1), t: life * rand(.5, 1), l: life, c });
  }
}
const mtx = new THREE.Matrix4(), col = new THREE.Color();
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i]; q.t -= dt; if (q.t <= 0) { parts.splice(i, 1); continue; }
    q.v.multiplyScalar(1 - 1.7 * dt); q.p.addScaledVector(q.v, dt);
  }
  parts.forEach((q, i) => {
    const k = q.t / q.l; mtx.makeScale(q.s * k, q.s * k, q.s * k).setPosition(q.p);
    pMesh.setMatrixAt(i, mtx); pMesh.setColorAt(i, col.copy(q.c).multiplyScalar(2.6 * k));
  });
  pMesh.count = parts.length; pMesh.instanceMatrix.needsUpdate = true; pMesh.instanceColor.needsUpdate = true;
}
const lights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 24, 1.8); scene.add(l); return l; });
let lightIdx = 0;
function flash(p, color, power) { const l = lights[lightIdx++ % 4]; l.position.copy(p); l.color.set(color); l.intensity = power; }
const beams = [], beamGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).rotateX(Math.PI / 2);
function beam(a, b, color, k = 1) { // k: 細さと明るさ
  const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2 * k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.lerpVectors(a, b, .5); m.lookAt(b); m.scale.set(.018 * k, .018 * k, a.distanceTo(b)); scene.add(m); beams.push({ m, t: .07 });
}
const waves = [], waveGeo = new THREE.SphereGeometry(1, 24, 16);
function explode(p, color, size) {
  burst(p, color, Math.round(24 * size), 11 * size, .24 * size, .8); burst(p, 0xffe2b0, 14, 6 * size, .3 * size, .45);
  flash(p, color, 150 * size); SFX.boom(p, size);
  const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .4, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.copy(p); scene.add(m); waves.push({ m, t: 0, size: 2.6 * size });
  shake = Math.max(shake, clamp(size * .5 * near(p), 0, .8));
}

// ───────── 武器モデル ─────────
const vm = new THREE.Group(); camera.add(vm); // 視野角を変えても武器の見た目の大きさが変わらないよう、描画時に縮尺を合わせる
const VM_FOV = 64;
const SK = window.FPSkins({ THREE, $, NET: window.FPSNet, models, S, post: { EffectComposer, RenderPass, UnrealBloomPass, OutputPass }, unpack: async b => new GLTFLoader().parseAsync(await unpackModel(b), ''), esc: s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`) }); // スキン(skins.js)
const guns = ['rifle', 'shotgun', 'launcher', 'blade'].map((n, i) => {
  const g = new THREE.Group(), m = models[n]; g.add(m);
  prepGun(m, i, WEAPONS[i].color); g.scale.setScalar(.8); g.visible = false; vm.add(g); return g;
});
function prepGun(m, i, color) {
  m.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; o.receiveShadow = false;
    if (o.material.name === 'glow') { o.userData.glow = true; o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), i === 3 ? .55 : 0).multiplyScalar(i === 3 ? 2 : 1.7) }); }
    else if (o.material.name === 'dot') o.material = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, .35, .2) });
    else o.material.envMapIntensity = 1.3; });
}
// ブレードの刃先のにじみ、斬った軌跡、斬り口の光
const EDGE = [[.13, -.029], [.22, -.033], [.34, -.037], [.46, -.0375], [.56, -.035], [.625, -.031], [.665, -.026], [.705, -.0195]]; // 刃先の(高さ, z)。blender/weapons.py の EDGE と同じ
const strip = (rows, color = WEAPONS[3].color) => { // 2点の組を並べた帯。1つ目が明るく、2つ目へ消えていく
  const p = [], c = [], ix = [], q = new THREE.Color(color); rows.forEach(([a, b, k = 1], i) => { p.push(...a, ...b); c.push(q.r * k, q.g * k, q.b * k, 0, 0, 0); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g;
};
const addMat = o => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...o });
const glowOf = (E, color, to) => [[-1, .02, .5], [1, .02, .4]].map(([d, w, k]) => { // 刃先から外と内へ広がる、ふちのない光
  const end = E.length - 1, m = new THREE.Mesh(strip(E.map(([y, z], i) => [[.0004, y, z], [.0004, y + (i === end ? w * .9 : 0), z + d * w * (i === 0 || i === end ? .25 : 1)], k * (i === 0 ? .2 : i === end ? .5 : 1)]), color), addMat({ vertexColors: true })); m.frustumCulled = false; to.add(m); return m;
});
let bladeArm = models.blade.getObjectByName('arm'), bladeGlow = glowOf(EDGE, WEAPONS[3].color, models.blade), bladeTip = [.735, -.022], bladeNow = 'b00'; const bladeSets = {};
const ARC = 26, arcMat = (depth) => new THREE.ShaderMaterial({ // u: 0 が今の刃、1 が古いほう。v: 0 が根もと、1 が切っ先
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: depth, side: THREE.DoubleSide, uniforms: { col: { value: new THREE.Color(WEAPONS[3].color) }, a: { value: 1 }, seed: { value: 0 } },
  vertexShader: 'varying vec2 k; void main() { k = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 k; uniform vec3 col; uniform float a, seed; float h(float x) { return fract(sin(x * 91.7 + seed) * 4373.1); } float n(float x) { float i = floor(x), f = fract(x); return mix(h(i), h(i + 1.), f * f * (3. - 2. * f)); }
    void main() { vec2 q = clamp(k, 0., 1.); /* ふちでは範囲をわずかに外れ、pow が壊れて画面が黒くなる */ float tail = max(1. - q.x, 1e-4), st = n(q.y * 34.) * .65 + n(q.y * 90.) * .35, rim = smoothstep(.86, .965, q.y) * (1. - smoothstep(.975, 1., q.y)), body = smoothstep(.12, .95, q.y) * (1. - smoothstep(.97, 1., q.y)); // 筋の入った薄い膜と、切っ先の鋭い線
      float s = body * pow(tail, 1.7) * mix(.16, .62, st * st) + rim * pow(tail, .8) * 1.5 + body * exp(-q.x * 16.) * .7; vec3 c = mix(col, vec3(1.), clamp(rim * tail * 1.1 + exp(-q.x * 22.) * .6, 0., .92)); gl_FragColor = vec4(clamp(c * s * a * 1.5, 0., 8.), 1.); }` });
const arcGeo = () => { const g = new THREE.BufferGeometry(), uv = [], ix = []; for (let i = 0; i <= ARC; i++) { uv.push(i / ARC, 0, i / ARC, 1); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ARC + 1) * 6), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); return g; };
const trail = new THREE.Mesh(arcGeo(), arcMat(false)); trail.frustumCulled = false; trail.visible = false; trail.renderOrder = 2; vm.add(trail);
const foeArc = (() => { const g = arcGeo(), p = g.attributes.position; for (let i = 0; i <= ARC; i++) { const a = -1.25 + i / ARC * 2.5; p.setXYZ(i * 2, Math.sin(a) * .5, 0, Math.cos(a) * .5); p.setXYZ(i * 2 + 1, Math.sin(a) * 1.55, 0, Math.cos(a) * 1.55); } return g; })(); // ほかの人が斬ったときの弧
const cuts = [], cutTex = (() => { // 両端が細くとがった光の線
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d'), d = x.createImageData(256, 32); for (let i = 0; i < 256; i++) for (let j = 0; j < 32; j++) { const u = Math.abs(i - 127.5) / 127.5, v = Math.abs(j - 15.5) / 15.5, w = (1 - u) ** .8, q = Math.max(0, 1 - v / Math.max(.03, w)), a = Math.min(1, q ** 3 + (v < w * .16 ? 1 : 0)) * (1 - u ** 4); d.data.set([255, 255, 255, a * 255], (j * 256 + i) * 4); } x.putImageData(d, 0, 0); return new THREE.CanvasTexture(c);
})();
function addCut(p, roll) { // 斬り口。白い線がのびて消え、色の線が少し遅れて残る
  for (const [c, w, l, t] of [[new THREE.Color(1.6, 1.35, 1.55), .13, 3.1, .13], [new THREE.Color(SK.glow(NET.id, 3, WEAPONS[3].color)).multiplyScalar(1.1), .42, 2.6, .26]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), addMat({ map: cutTex, color: c, depthTest: false })); m.position.copy(p); m.quaternion.copy(camera.quaternion); m.rotateZ(roll); scene.add(m); cuts.push({ m, w, l, t, T: t }); }
}
function updateCuts(dt) { for (let i = cuts.length - 1; i >= 0; i--) { const q = cuts[i]; if ((q.t -= dt) <= 0) { scene.remove(q.m); q.m.geometry.dispose(); q.m.material.dispose(); cuts.splice(i, 1); continue; } const k = 1 - q.t / q.T; q.m.scale.set(q.l * (1 - (1 - k) ** 4), q.w * (1 - k) ** 1.5, 1); q.m.material.opacity = 1 - k * k; } }
const muzzleTex = (() => { // ふちがぼけた小さな光
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.22, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();
const muzzle = new THREE.Mesh(new THREE.PlaneGeometry(.2, .2), new THREE.MeshBasicMaterial({ map: muzzleTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
muzzle.position.set(.2, -.15, -.95); muzzle.visible = false; vm.add(muzzle);

// 装備しているスキンを、手に持つ武器に付ける
const gunNow = ['r00', 'g00', 'l00'];
function wear() {
  const eq = SK.me.eq; ['r', 'g', 'l'].forEach((s, i) => { const id = eq[s]; if (id === gunNow[i]) return; gunNow[i] = id; const m = guns[i].children[0]; SK.paint(m, id); m.traverse(o => { if (o.isMesh && o.userData.glow) o.material.color.set(SK.glow(NET.id, i, WEAPONS[i].color)).multiplyScalar(1.7); }); });
  const id = eq.b, m = id === 'b00' ? models.blade : SK.model(id); if (!m) { setTimeout(wear, 500); return; } if (id === bladeNow) return; bladeNow = id; const c = SK.glow(NET.id, 3, WEAPONS[3].color), E = id === 'b00' ? EDGE : window.FPSBlades[id].e;
  const q = bladeSets[id] ||= (() => { if (id === 'b00') return { m, arm: bladeArm, glow: bladeGlow }; const k = m.clone(); prepGun(k, 3, c); return { m: k, arm: k.getObjectByName('arm'), glow: glowOf(E, c, k) }; })();
  guns[3].clear(); guns[3].add(q.m); bladeArm = q.arm; bladeGlow = q.glow; bladeTip = id === 'b00' ? [.735, -.022] : E.reduce((a, b) => Math.hypot(...a) > Math.hypot(...b) ? a : b); trail.material.uniforms.col.value.set(c);
}
SK.onown = wear;

// ───────── 状態 ─────────
const pl = { pos: V(), vel: V(), yaw: 0, pitch: 0, hw: .4, h: 1.75, eye: 1.6, low: false };
const keys = {}, mouse = { l: false, r: false };
let state = 'menu', time = 0, shake = 0, enemies = [], bolts = [], rockets = [], items = [], grens = [], wells = [], corpses = [], strikes = [];
let G = {};
// 友達対戦の状態。NET は通信(net.js)、MP は試合
const NET = window.FPSNet, MP = { sp: {}, on: false, menu: false, t0: 0, players: new Map(), over: false, solo: false, bots: [], size: 0, score: [0, 0], busy: false }; // size: 1チームの人数(0 は個人戦)
const teamOf = id => MP.players.get(id)?.t ?? -1, mates = (a, b) => MP.size > 0 && a !== b && teamOf(a) >= 0 && teamOf(a) === teamOf(b), mate = id => mates(NET.id, id);
const PVP = { goal: 20, minutes: 10, respawn: 3, protect: 3.5, streak: 5, scale: [.82, .54, .36] }; // scale: 武器ごとの対人ダメージ倍率
const pv = i => MP.on ? PVP.scale[i] : 1, arr = v => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
function reset() {
  SK.clear();
  for (const a of [enemies, bolts, rockets, items, grens, wells, corpses, strikes]) { a.forEach(e => scene.remove(e.m)); a.length = 0; }
  pl.pos.set(0, 0, 22); pl.vel.set(0, 0, 0); pl.yaw = 0; pl.pitch = 0;
  G = { hp: CFG.hp, hurtAt: -99, boosts: 1, dashAt: -9, slideT: 0, slideAt: -9, sprint: false, spr: 0, meleeT: 0, meleeAt: -9, grav: CFG.gravLow, zero: false, gT: CFG.lowTime, warned: false, nades: 2, streak: 0, strike: 0, eyeH: 1.6, ground: true, score: 0, kills: 0, combo: 0, comboT: 0,
    wave: 0, queue: [], spawnT: 0, breakT: 2.5, weapon: 0, nextShot: 0, reload: 0, trigger: false,
    ammo: WEAPONS.map(w => w.mag), res: WEAPONS.map(w => w.reserve), recoil: 0, bob: 0, zoom: 0, swap: 0, safe: V(0, 0, 22), dirT: 0, dirFrom: V(), hitT: 0, vig: 0, stepT: 0 };
}

// ───────── 敵 ─────────
for (const n of ['soldier', 'drone', 'chaser', 'heavy', 'boss']) models[n].traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material.name !== 'glow') o.material.envMapIntensity = 1.5; } });
models.soldier.traverse(o => { if (o.isMesh && o.material.name !== 'glow') { o.material.color.setScalar(.6); o.material.envMapIntensity = 1; } }); // 白い服が明るい所で飛ばないように
function enemyMesh(type, src) { // src: 兵士のスキン
  const g = new THREE.Group(), m = (src || models[type]).clone(), eye = new THREE.MeshBasicMaterial({ color: new THREE.Color(ENEMY[type].color).multiplyScalar(2.4) });
  m.traverse(o => { if (o.isMesh && o.material.name === 'glow') { o.material = eye; o.castShadow = false; } }); g.add(m); g.userData.eye = eye;
  if (type === 'soldier') g.userData.legs = ['thighL', 'thighR', 'shinL', 'shinR'].map(n => m.getObjectByName(n));
  if (type === 'soldier') { const [a, b, c, d] = g.userData.legs; a.attach(c); b.attach(d); } // すねを太ももにつなぐ
  return g;
}
function spawn(type, at) {
  const T = ENEMY[type], a = rand(Math.PI * 2), d = rand(52, 64), m = enemyMesh(type);
  const hp = T.hp * (1 + (G.wave - 1) * .06);
  const e = { type, T, m, hp, max: hp, vel: V(), fire: rand(1, 2.5), left: 0, gap: 0, side: rand() < .5 ? 1 : -1, sideT: rand(1, 3), ph: rand(9), flash: 0, see: false, seeT: rand(.3) };
  if (type === 'soldier' && !at) { // 軌道から降下してくる
    let x, z, n = 0; do { x = rand(-28, 28); z = rand(-28, 28); } while (++n < 20 && Math.hypot(x - pl.pos.x, z - pl.pos.z) < 18);
    at = V(x, 26, z); e.vel.y = -9; e.goal = V(x, 0, z);
  }
  m.position.copy(at || V(Math.cos(a) * d, rand(12, 24), Math.sin(a) * d)); scene.add(m); enemies.push(e); return e;
}
function startWave() {
  const n = ++G.wave, q = [];
  for (let i = 0; i < 3 + n * 2; i++) { const r = rand(); q.push(n > 1 && r < .16 ? 'chaser' : n > 1 && r < .4 ? 'drone' : 'soldier'); }
  for (let i = 0; i < Math.floor(n / 3) + (n > 4 ? 1 : 0); i++) q.splice(Math.floor(rand(q.length)), 0, 'heavy');
  if (n % 5 === 0) q.unshift('boss');
  G.nades = Math.min(4, G.nades + (n > 1 ? 1 : 0)); G.queue = q; G.spawnT = 0; G.breakT = 0;
  banner(n % 5 === 0 ? `ウェーブ ${n} 大型機が接近中` : `ウェーブ ${n}`); SFX.wave();
}
const v1 = V(), v2 = V(), v3 = V();
// 何度も出し入れするものの形。毎回作ると、長く遊ぶほどメモリーにたまる
const GEO = { rocket: new THREE.SphereGeometry(.2, 14, 10), nade: new THREE.IcosahedronGeometry(.14, 1), grav: new THREE.OctahedronGeometry(.36), ammo: new THREE.BoxGeometry(.46, .46, .46), well: new THREE.SphereGeometry(.55, 24, 18), rings: [0, 1, 2].map(k => new THREE.RingGeometry(.62 + k * .3, .7 + k * .36, 48)), strike: new THREE.CylinderGeometry(3.2, 3.2, 160, 32, 1, true) };
// 箱型の体を動かす。横にぶつかったら true を返す
function moveBody(p, v, hw, h, dt) {
  const hits = b => p.x + hw > b.min.x && p.x - hw < b.max.x && p.z + hw > b.min.z && p.z - hw < b.max.z && p.y + h > b.min.y && p.y < b.max.y;
  let blocked = false, ground = false;
  for (const k of ['x', 'z']) { p[k] += v[k] * dt; for (const b of solids) if (hits(b)) { const st = b.max.y - p.y; if (st > 0 && st <= .45) { p.y = b.max.y + .001; continue; } p[k] = v[k] > 0 ? b.min[k] - hw - .001 : b.max[k] + hw + .001; blocked = true; } }
  p.y += v.y * dt; for (const b of solids) if (hits(b)) { if (v.y <= 0) { p.y = b.max.y; ground = true; } else p.y = b.min.y - h - .001; v.y = 0; }
  return { blocked, ground };
}
const feet = V();
function updateSoldier(e, head, dt) {
  const p = e.m.position, T = e.T;
  if (!e.goal || (e.goalT = (e.goalT ?? 1) - dt) < 0) {
    const a = Math.atan2(p.x - head.x, p.z - head.z) + rand(-1.1, 1.1), d = rand(9, 21);
    e.goal = V(clamp(head.x + Math.sin(a) * d, -29, 29), head.y + rand(-1, 3), clamp(head.z + Math.cos(a) * d, -29, 29)); e.goalT = rand(1.6, 3.6);
  }
  const gx = e.goal.x - p.x, gz = e.goal.z - p.z, gl = Math.hypot(gx, gz), go = gl > .8 ? T.speed / gl : 0;
  feet.set(p.x, p.y - 1.1, p.z);
  if (G.zero) {
    e.vel.lerp(v2.set(gx * go * .8, clamp(e.goal.y - p.y, -3, 3), gz * go * .8), 1 - Math.exp(-1.2 * dt)); moveBody(feet, e.vel, .32, 1.95, dt); e.ground = false;
  } else {
    const k = 1 - Math.exp(-(e.ground ? 9 : 1.2) * dt); e.vel.x += (gx * go - e.vel.x) * k; e.vel.z += (gz * go - e.vel.z) * k;
    e.vel.y -= G.grav * dt; const r = moveBody(feet, e.vel, .32, 1.95, dt);
    if (r.ground && (r.blocked || rand() < dt * .12)) e.vel.y = r.blocked ? 8.2 : 5.5; // 低重力の大ジャンプ
    e.ground = r.ground;
  }
  p.set(feet.x, feet.y + 1.1, feet.z);
  const sp = Math.hypot(e.vel.x, e.vel.z); e.ph += sp * dt * 1.5;
  e.m.rotation.set(0, Math.atan2(head.x - p.x, head.z - p.z), 0); if (!e.ground) e.m.rotateZ(Math.sin(time + e.side) * .12);
  const [a, b, c, d] = e.m.userData.legs, amp = Math.min(.8, sp * .15), q = e.ph * 1.4;
  if (e.ground) { a.rotation.x = Math.sin(q) * amp - amp * .15; b.rotation.x = -Math.sin(q) * amp - amp * .15; c.rotation.x = Math.max(0, Math.cos(q)) * amp * 1.5 + .08; d.rotation.x = Math.max(0, -Math.cos(q)) * amp * 1.5 + .08; }
  else { a.rotation.x = -.55; b.rotation.x = -.1; c.rotation.x = .9; d.rotation.x = .6; }
  if (p.y < -26) { e.hp = 0; kill(e, true, '落下撃墜'); return false; }
  return true;
}
function wellPull(e, dt) { // 重力グレネードに吸い込まれる
  for (const w of wells) {
    const d = v2.subVectors(w.m.position, e.m.position), l = d.length(); if (l > 11 || w.t < 0) continue;
    const k = e.type === 'boss' ? .12 : e.type === 'heavy' ? .4 : 1;
    d.divideScalar(l || 1); const sx = -d.z * 5, sz = d.x * 5; d.multiplyScalar(Math.min(13, l * 5)); d.x += sx; d.z += sz;
    e.vel.lerp(d, (1 - Math.exp(-6 * dt)) * k); e.m.position.addScaledVector(e.vel, dt); pushOut(e.m.position, e.T.r * .7);
    if (k === 1) { e.m.rotateX(dt * 5); e.m.rotateY(dt * 3); }
    e.hp -= 16 * dt; e.flash = .5; if (e.hp <= 0) kill(e, true, '重力撃墜');
    return k === 1;
  }
  return false;
}
const eyePos = () => v3.set(pl.pos.x, pl.pos.y + pl.eye, pl.pos.z);
function updateEnemies(dt) {
  const head = eyePos().clone();
  for (const e of [...enemies]) {
    if (e.hp <= 0 || e.net) continue;
    const p = e.m.position, T = e.T, to = v1.subVectors(head, p), dist = to.length(); to.divideScalar(dist || 1);
    if ((e.seeT -= dt) < 0) { e.seeT = .25; e.see = canSee(p, head); }
    if ((e.sideT -= dt) < 0) { e.sideT = rand(1.2, 3.2); e.side *= -1; }
    if (wells.length && (wellPull(e, dt) || e.hp <= 0)) continue;
    const want = v2.set(0, 0, 0);
    if (e.type === 'soldier') { /* 歩兵は下で動かす */ } else if (e.type === 'chaser') {
      want.copy(to).multiplyScalar(T.speed); if (!e.see) want.set(to.x, .9, to.z).multiplyScalar(T.speed * .7);
    } else {
      const flat = Math.hypot(head.x - p.x, head.z - p.z), k = clamp((flat - T.range) / 6, -1, 1);
      want.set(to.x * k, 0, to.z * k).multiplyScalar(T.speed);
      want.x += -to.z * e.side * T.speed * .55; want.z += to.x * e.side * T.speed * .55;
      const hover = head.y + (e.type === 'boss' ? 8 : e.type === 'heavy' ? 5 : 3) + Math.sin(time * 1.3 + e.ph) * 1.2 + (e.see ? 0 : 4);
      want.y = clamp((hover - p.y) * 1.5, -T.speed, T.speed);
    }
    for (const o of enemies) if (o !== e) { // 味方同士で離れる
      const dx = p.x - o.m.position.x, dy = p.y - o.m.position.y, dz = p.z - o.m.position.z, q = dx * dx + dy * dy + dz * dz, r = T.r + o.T.r + 1.2;
      if (q < r * r && q > .001) { const k = 5 / Math.sqrt(q); want.x += dx * k; want.y += dy * k; want.z += dz * k; }
    }
    if (e.type === 'soldier') { p.x += want.x * dt * .3; p.z += want.z * dt * .3; if (!updateSoldier(e, head, dt)) continue; }
    else {
    e.vel.lerp(want, 1 - Math.exp(-(e.type === 'chaser' ? 2.6 : 2) * dt));
    p.addScaledVector(e.vel, dt); pushOut(p, T.r);
    e.m.lookAt(head); e.m.rotateZ(clamp(e.side * e.vel.length() * .02, -.3, .3));
    }
    e.flash = Math.max(0, e.flash - dt * 7);
    e.m.userData.eye.color.set(T.color).multiplyScalar(2.4 + e.flash * 5);
    if (e.type === 'chaser') {
      if (rand() < dt * 22) burst(p, T.color, 1, 1, .16, .35);
      if (dist < 1.9) { e.hp = 0; hurt(T.dmg, p); kill(e, false); continue; }
    } else {
      e.fire -= dt;
      if (e.fire < 0 && e.left === 0) { if (e.see && dist < 65 && enemies.filter(o => o.left > 0).length < 2 + G.wave * .5) { /* 同時に撃つ数を制限 */ e.left = T.burst; e.gap = 0; e.miss = rand(.02, .075); } else e.fire = .3; }
      if (e.left > 0 && (e.gap -= dt) <= 0) {
        e.left--; e.gap = e.type === 'soldier' ? .1 : .13; shootBolt(e, head, dist);
        if (e.left === 0) e.fire = T.rate * rand(.8, 1.3) / (1 + G.wave * .03);
      }
    }
  }
}
const boltGeo = new THREE.SphereGeometry(.13, 10, 8);
function shootBolt(e, head, dist) {
  const T = e.T, m = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(T.color).multiplyScalar(2.6) }));
  const from = e.m.position, aim = head.clone().addScaledVector(pl.vel, dist / T.bolt * rand(.0, .75)); aim.y -= .35;
  const spread = e.type === 'boss' ? .1 : e.type === 'soldier' ? e.miss : .035;
  const d = aim.sub(from).normalize().add(V().randomDirection().multiplyScalar(spread)).normalize();
  m.position.copy(from).addScaledVector(d, T.r + .2); m.lookAt(head); m.scale.z = 3.2; if (e.type === 'boss') m.scale.multiplyScalar(1.5);
  scene.add(m); bolts.push({ m, v: d.multiplyScalar(T.bolt), t: 5, dmg: T.dmg }); SFX.enemy(from, { soldier: 1, drone: 1.3, heavy: .72, boss: .6 }[e.type]);
}
const dnums = [], dnumV = V();
function dmgNum(e, d, head) { // 与えたダメージを敵のそばに出す
  if (!S.dnum) return; let q = dnums.find(n => n.e === e && n.t > .55); if (!q) { q = dnums.length < 14 ? { el: $('dnums').appendChild(document.createElement('span')) } : dnums.reduce((a, b) => a.t < b.t ? a : b); if (!dnums.includes(q)) dnums.push(q); q.n = 0; q.p = e.m.position.clone(); q.x = rand(-14, 14); }
  q.e = e; q.n += Math.max(1, Math.round(d)); q.t = .8; q.el.textContent = q.n; q.el.className = head ? 'h' : '';
}
function damageEnemy(e, d, head, w = 0) { // w: 0〜2 は武器の番号、3 近接、4 重力グレネード、5 軌道砲、6 ブレード(サーバーの確認に使う)
  if (e.net) { // 対戦相手には「当たった」と伝え、体力は相手側で減らす
    if (!e.alive || MP.over || mate(e.net)) return;
    if (e.shield.visible) { dmgNum(e, d, false); const q = dnums.find(n => n.e === e && n.t > .7); if (q) { q.el.textContent = '無敵'; q.n = 0; } G.hitT = .12; $('hit').style.color = '#6fe3ff'; SFX.impact(e.m.position); NET.send('hit', { d: Math.round(d), h: !!head, w }, e.net); return; } // 復活直後。減らすかどうかはサーバーが決める
    dmgNum(e, d, head); G.hitT = .12; $('hit').style.color = head ? '#ffd23f' : '#fff'; e.flash = 1; head ? SFX.head() : SFX.hit();
    NET.send('hit', { d: Math.round(d), h: !!head, w }, e.net); return;
  }
  if (e.hp <= 0) return; dmgNum(e, d, head); e.hp -= d; e.flash = 1; G.hitT = .12; $('hit').style.color = e.hp <= 0 ? '#ff6a4d' : head ? '#ffd23f' : '#fff';
  if (e.type === 'soldier' && e.fire < .25 && !e.left) e.fire = .25; // のけぞり
  if (e.hp <= 0) { e.fx = SK.fxOf(NET.id, w); kill(e, true, head ? 'ヘッドショット' : '', head ? 50 : 0); } else head ? SFX.head() : SFX.hit();
}
function fxKill(name, c) { const p = c.m.position.clone(), t = SK.fx(scene, name, p, c.m); flash(p, FX_LIGHT[name] || 0xffffff, 40); c.v.multiplyScalar(.12); c.spin.multiplyScalar(.15); c.t = Math.max(t, 2.6); } // 課金スキンの演出
const FX_LIGHT = { hole: 0x9a5cff, ice: 0x8fdcff, fire: 0xff7a18, volt: 0xd8f0ff, saku: 0xff9ac0, conf: 0xffe080, pix: 0x40ffb0, gold: 0xffc040, nova: 0xffe0a0, bub: 0x9fe8ff, crys: 0xb060ff, soul: 0x60ffb0 };
function kill(e, scored, label = '', bonus = 0) {
  if (!enemies.includes(e)) return;
  const p = e.m.position.clone(); enemies.splice(enemies.indexOf(e), 1); e.hp = 0;
  if (e.type === 'soldier') { // 倒れた歩兵は重力に従って漂う
    const v = p.clone().sub(pl.pos).setY(0).normalize().multiplyScalar(4).add(e.vel); v.y += 2.5;
    corpses.push({ m: e.m, v, spin: V().randomDirection().multiplyScalar(4), t: 3.5 }); burst(p, e.T.color, 16, 6, .13, .7); flash(p, e.T.color, 30); SFX.down(p);
    e.m.userData.eye.color.set(0x181818); if (e.fx) fxKill(e.fx, corpses[corpses.length - 1]);
  } else { if (e.fx) SK.fx(scene, e.fx, p); scene.remove(e.m); explode(p, e.T.color, { drone: 1, chaser: 1, heavy: 1.8, boss: 4 }[e.type]); }
  if (!scored) return;
  SFX.kill(); if (label === 'ヘッドショット') SFX.head();
  G.kills++; G.combo = Math.min(G.combo + 1, 10); G.comboT = 4; const pts = (e.T.score + bonus) * G.combo; G.score += pts; feed(`+${pts}`, label);
  if (++G.streak % CFG.streak === 0) { G.strike = 1; banner(`${G.streak} 連続撃墜  ${keyName(S.bind.KeyF || 'KeyF')} キーで軌道砲`); SFX.wave(); }
  const r = rand();
  if (e.type === 'boss') { item('grav', p); item('ammo', p.clone().add(V(2, 0, 0))); } else if (r < .13) item('grav', p); else if (r < .25 || e.type === 'heavy') item('ammo', p);
}
function item(kind, p) {
  const m = new THREE.Mesh(GEO[kind],
    new THREE.MeshBasicMaterial({ color: kind === 'grav' ? new THREE.Color(1.3, .6, 2.6) : new THREE.Color(.7, 2, .6) }));
  const x = clamp(p.x, -30, 30), z = clamp(p.z, -30, 30), o = V(x, 28, z), y = 28 - rayBoxes(o, V(0, -1, 0), 40);
  m.position.set(x, Math.max(y, 0) + .7, z); scene.add(m); items.push({ m, kind, t: 25 });
}

// ───────── プレイヤー ─────────
function hurt(d, from, by = 0, head = false, hp) { // hp: サーバーが決めた残り体力(友達対戦)
  if (state !== 'play' || G.deadT > 0 || MP.over || (MP.on && hp === undefined && time < G.safeT)) return;
  if (MP.on && NET.open && hp === undefined) { if (time - (G.selfAt ?? -9) > .2) { G.selfAt = time; NET.send('self', { d }, NET.id); } return; } // 落下などは知らせるだけ。体力はサーバーが決める
  G.hurtAt = time; G.vig = 1; shake = Math.max(shake, .22); SFX.hurt();
  if (from) { G.dirT = 1; G.dirFrom.copy(from); }
  if (hp !== undefined) { G.hp = hp; return; } G.hp -= d;
  if (G.hp <= 0) { G.hp = 0; if (MP.on) mpDie(by, head); else gameOver(); }
}
function overlaps(b) {
  const p = pl.pos, w = pl.hw;
  return p.x + w > b.min.x && p.x - w < b.max.x && p.z + w > b.min.z && p.z - w < b.max.z && p.y + pl.h > b.min.y && p.y < b.max.y;
}
function tryStand() { if (!pl.low) return true; pl.h = 1.75; if (solids.some(overlaps)) { pl.h = 1.1; return false; } pl.low = false; return true; }
function movePlayer(dt) {
  const p = pl.pos, v = pl.vel;
  const fx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), fz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0), l = Math.hypot(fx, fz) || 1;
  const s = Math.sin(pl.yaw), c = Math.cos(pl.yaw), wx = (fx * c + fz * s) / l, wz = (-fx * s + fz * c) / l;
  const shift = keys.ShiftLeft || keys.ShiftRight, jump = keys.jump, crouchHit = keys.slide, dash = keys.dash; keys.jump = keys.slide = keys.dash = false;
  G.sprint = shift && fz < 0 && !ads() && (!mouse.l || blade()) && !G.zero && G.slideT <= 0 && !pl.low;
  if (G.zero) { // 無重力:見ている方向へ飛ぶ
    tryStand(); G.slideT = 0; const cp = Math.cos(pl.pitch), sp = Math.sin(pl.pitch);
    v2.set((fx * c + fz * s * cp) / l, -fz * sp / l + (keys.Space ? .8 : 0) - (crouchKey() ? .8 : 0), (-fx * s + fz * c * cp) / l);
    if (v2.lengthSq() > 1) v2.normalize();
    if (dash && time - G.dashAt > .8) { // 押した方向へ一気に飛び出す。反対向きの勢いは消えるので、急な切り返しにも使える
      G.dashAt = time; v3.copy(v2); if (v3.lengthSq() < .01) camera.getWorldDirection(v3); v3.normalize(); v.multiplyScalar(.25).addScaledVector(v3, CFG.zeroDash * (blade() ? CFG.bladeDash : 1)); burst(v1.set(p.x, p.y + .8, p.z), 0x6fc8ff, 14, 6, .14, .4); SFX.dash();
    }
    const drive = v2.lengthSq() > .01, top = (shift && !ads() ? CFG.zeroBoost : ads() ? CFG.zeroSpeed * .7 : CFG.zeroSpeed) * (blade() ? CFG.bladeFly : 1);
    if (drive) { // 入力した向きの速度へ直接寄せる。横滑りが残らず、思った方向へ曲がれる
      const fast = v.length(), want = v2.multiplyScalar(Math.max(top, time - G.dashAt < .35 ? Math.min(fast, CFG.zeroDash * (blade() ? CFG.bladeDash : 1)) : 0)), dl = v3.subVectors(want, v).length(); if (dl > 0) v.addScaledVector(v3, Math.min(1, CFG.zeroAccel * dt / dl));
    } else v.multiplyScalar(Math.exp(-CFG.zeroBrake * dt));
    const r = Math.hypot(p.x, p.z); if (r > 58) { v.x -= p.x / r * (r - 58) * 8 * dt; v.z -= p.z / r * (r - 58) * 8 * dt; } // 遠くへ流されないようにする
    if (p.y > 28) v.y -= (p.y - 28) * 8 * dt; if (p.y < -8) v.y += (-8 - p.y) * 8 * dt;
  } else {
    const running = Math.hypot(v.x, v.z);
    if (crouchHit && G.ground && running > 7.5 && time - G.slideAt > 1) { // スライディング
      G.slideT = CFG.slideTime; G.slideAt = time; const k = CFG.slide * (blade() ? CFG.bladeDash : 1) / running; v.x *= k; v.z *= k; SFX.slide();
    }
    if (G.slideT > 0) { G.slideT -= dt; const k = Math.exp(-(G.ground ? 1.1 : 0) * dt); v.x *= k; v.z *= k; }
    if (G.slideT > 0 || crouchKey()) { pl.low = true; pl.h = 1.1; } else tryStand();
    let max = (pl.low ? CFG.crouch : ads() ? CFG.walk * .65 : G.sprint ? CFG.sprint : CFG.walk) * (blade() ? CFG.bladeRun : 1);
    if (G.slideT <= 0 && (G.ground || fx || fz)) {
      if (!G.ground) max = Math.max(max, Math.min(18, v.x * wx + v.z * wz)); // 空中では勢いを保つ
      const dx = wx * max - v.x, dz = wz * max - v.z, dl = Math.hypot(dx, dz), acc = (G.ground ? CFG.accelGround : CFG.accelAir) * dt;
      if (dl > 0) { const k = Math.min(1, acc / dl); v.x += dx * k; v.z += dz * k; }
    }
    if (G.ground) G.boosts = 1;
    if (jump) {
      if (G.ground) { v.y = CFG.jump; G.ground = false; G.slideT = 0; SFX.jump(); }
      else if (G.boosts > 0) { G.boosts--; v.y = Math.max(v.y, 0) * .3 + CFG.boost; burst(v2.set(p.x, p.y, p.z), 0x6fc8ff, 14, 5, .14, .4); SFX.dash(); }
    }
    if (dash && !G.ground && time - G.dashAt > 1) { G.dashAt = time; const f = fx || fz, q = CFG.dashSpeed * (blade() ? CFG.bladeDash : 1); v.x = (f ? wx : -s) * q; v.z = (f ? wz : -c) * q; v.y = Math.max(v.y, .8); SFX.dash(); }
    v.y -= G.grav * dt;
  }

  const wasGround = G.ground;
  for (const k of ['x', 'z']) {
    p[k] += v[k] * dt;
    for (const b of solids) if (overlaps(b)) {
      const step = b.max.y - p.y;
      if (wasGround && step > 0 && step <= .55) { // 段差を上る
        const y = p.y; p.y = b.max.y + .001; if (!solids.some(overlaps)) { G.stepUp = (G.stepUp || 0) + p.y - y; continue; } p.y = y;
      }
      p[k] = v[k] > 0 ? b.min[k] - pl.hw - .001 : b.max[k] + pl.hw + .001; v[k] = 0;
    }
  }
  p.y += v.y * dt; G.ground = false;
  for (const b of solids) if (overlaps(b)) {
    if (v.y <= 0) { p.y = b.max.y; G.ground = true; if (!wasGround && v.y < -2.5) SFX.land(clamp(-v.y * .05, .15, .7)); if (v.y < -9) shake = Math.max(shake, .12); } else p.y = b.min.y - pl.h - .001;
    v.y = 0;
  }
  if (G.zero) G.ground = false;
  if (G.ground && Math.max(Math.abs(p.x), Math.abs(p.z)) < 29) G.safe.copy(p);
  for (const q of pads) if (Math.hypot(p.x - q.x, p.z - q.z) < 1.4 && Math.abs(p.y - q.y) < .4) {
    // 外側の足場へ飛ばす
    const T = 1.7; v.y = 5.6 / T + .5 * G.grav * T; v.x = Math.sign(q.x) * 16.5 / T; v.z = Math.sign(q.z) * 16.5 / T; G.slideT = 0; p.y += .05; G.ground = false; SFX.pad();
  }
  if (p.y < -28) { if (MP.on) hurt(999, null); else { p.copy(G.safe); v.set(0, 0, 0); hurt(30, null); banner('落下した'); } }
}
function selectWeapon(i) { if (i === G.weapon || !WEAPONS[i]) return; G.weapon = i; if (S.adsT && blade()) mouse.r = false; G.reload = 0; G.swap = .28; G.nextShot = Math.max(G.nextShot, time + .28); stopReload(); SFX.draw(); }
function reload() { const w = WEAPONS[G.weapon]; if (G.reload > 0 || G.ammo[G.weapon] === w.mag || G.res[G.weapon] <= 0) return; G.reload = w.reload; SFX.reload(G.weapon, w.reload); if (MP.on) NET.send('act', 1); }
function fire() {
  const i = G.weapon, w = WEAPONS[i]; if (w.blade) return slash();
  if (MP.over || time < G.nextShot || G.reload > 0 || G.spr > .45 || time - G.meleeAt < .35) return;
  if (G.ammo[i] <= 0) { if (G.res[i] > 0) reload(); else if (G.trigger) SFX.empty(); G.trigger = false; return; }
  if (!w.auto && !G.trigger) return; G.trigger = false;
  G.shots = (G.shots || 0) + 1; G.ammo[i]--; G.nextShot = time + w.rate; G.recoil = Math.min(1.3, G.recoil + (w.auto ? .35 : 1)); pl.pitch = Math.min(1.54, pl.pitch + w.kick * .55); pl.yaw += rand(-1, 1) * w.kick * .25;
  SFX.shot[i](); muzzle.visible = true; muzzle.material.color.set(w.color).multiplyScalar(1.15); muzzle.rotation.z = rand(6); muzzle.scale.setScalar(rand(.45, .8) * (i ? 1.45 : 1) * (1 - G.zoom * .35)); G.muz = .03;
  camera.updateMatrixWorld(); const o = camera.getWorldPosition(V()), mz = muzzle.getWorldPosition(V()), base = camera.getWorldDirection(V());
  flash(mz, w.color, 2.5); G.safeT = 0; const ends = [];
  if (!w.pellets) {
    const m = new THREE.Mesh(GEO.rocket, new THREE.MeshBasicMaterial({ color: new THREE.Color(wcol(NET.id, i)).multiplyScalar(2.4) }));
    m.position.copy(o).addScaledVector(base, .6); scene.add(m); rockets.push({ m, v: base.multiplyScalar(42), t: 4, dmg: w.dmg * pv(2) }); if (MP.on) NET.send('rocket', { p: arr(m.position), v: arr(rockets[rockets.length - 1].v) }); return;
  }
  const total = new Map(), heads = new Set();
  for (let n = 0; n < w.pellets; n++) {
    const sp = w.spread * (mouse.r ? (w.auto ? .08 : .5) : G.ground ? 1 : 1.15) + (mouse.r ? .3 : 1) * (w.auto ? G.recoil * .006 : 0);
    const d = base.clone().add(V().randomDirection().multiplyScalar(sp * Math.sqrt(rand()))).normalize();
    let t = rayBoxes(o, d, 200), hit = null, head = false;
    for (const e of enemies) { if (e.net && mate(e.net)) continue; const q = enemyHit(o, d, e); if (q.t < t) { t = q.t; hit = e; head = q.head; } }
    if (head) heads.add(hit);
    const end = o.clone().addScaledVector(d, t); beam(mz.clone().lerp(end, Math.min(.5, 1.6 / t)), end, wcol(NET.id, i), .55); ends.push(arr(end));
    if (hit) { total.set(hit, (total.get(hit) || 0) + w.dmg * (w.pellets > 1 ? clamp(1 - (t - 5) / 15, .08, 1) /* 散弾は5mまで最大、19mでほぼ無力 */ : 1) * (head ? 2 : 1)); burst(end, hit.T.color, 3, 5, .1, .3); }
    else if (t < 199) burst(end, wcol(NET.id, i), 4, 4, .08, .3);
  }
  if (total.size) G.hits = (G.hits || 0) + 1; if (heads.size) G.heads = (G.heads || 0) + 1; for (const [e, d] of total) damageEnemy(e, d * pv(i), heads.has(e), i); if (!total.size && ends.length) SFX.impact(v1.fromArray(ends[0]));
  if (MP.on) NET.send('shot', { w: i, e: ends });
}
// 無重力中の床下は危険区域。通り抜けはできるが、居座ると体力が減り、相手のレーダーにも映る
const underGrid = new THREE.GridHelper(96, 24, 0xff3b30, 0xff3b30); underGrid.position.y = -1.6; underGrid.material.transparent = true; underGrid.material.opacity = .32; underGrid.material.depthWrite = false; underGrid.visible = false; scene.add(underGrid);
function updateUnder(dt) {
  underGrid.visible = G.zero; const inside = G.zero && !(G.deadT > 0) && !MP.over && pl.pos.y < CFG.underY;
  if (!G.zero || G.deadT > 0) G.under = 0; else G.under = clamp((G.under || 0) + (inside ? dt : -dt * .5), 0, CFG.underGrace); // 出入りをくり返しても、猶予はすぐには戻らない
  if (inside && G.under >= CFG.underGrace) { if ((G.underT = (G.underT || 0) - dt) <= 0) { G.underT = .5; if (MP.on) G.safeT = 0; hurt(CFG.underDmg, null); if (state !== 'play') { $('under').hidden = true; return; } } } else G.underT = 0;
  const e = $('under'); if (e.hidden === inside) { e.hidden = !inside; if (inside) SFX.alarm(); } if (inside) $('under-t').textContent = G.under < CFG.underGrace ? `あと ${(CFG.underGrace - G.under).toFixed(1)} 秒でダメージ` : 'ダメージを受けています';
}
// 重力の切り替え
function updateGravity(dt) {
  if (MP.on) { const per = CFG.lowTime + CFG.zeroTime, ph = ((performance.now() - MP.t0) / 1000) % per, z = ph >= CFG.lowTime; G.gT = z !== G.zero ? 0 : z ? per - ph : CFG.lowTime - ph; }
  else { if (!G.wave) return; G.gT -= dt; }
  if (!G.warned && G.gT < 4) { G.warned = true; if (!G.zero) banner('まもなく無重力'); else banner('重力が戻る  足場へ'); SFX.alarm(); }
  if (G.gT <= 0) {
    G.zero = !G.zero; G.warned = false; G.gT = G.zero ? CFG.zeroTime : CFG.lowTime; SFX.grav(G.zero);
    banner(G.zero ? '無重力' : '低重力'); if (G.zero) { pl.vel.y += 2.2; for (const e of enemies) if (e.type === 'soldier') e.vel.y += rand(1, 3); }
  }
  G.grav += ((G.zero ? 0 : CFG.gravLow) - G.grav) * (1 - Math.exp(-4 * dt));
}
const wellMat = new THREE.MeshBasicMaterial({ color: 0x000000 }), wellRing = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, .6, 2.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
function throwNade() {
  if (G.deadT > 0 || MP.over) return; if (G.nades <= 0) { SFX.empty(); return; } G.nades--; G.safeT = 0; SFX.swing();
  const m = new THREE.Mesh(GEO.nade, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, .6, 2.8) })), d = camera.getWorldDirection(V());
  m.position.copy(camera.position).addScaledVector(d, .5); scene.add(m); grens.push({ m, v: d.multiplyScalar(24).addScaledVector(pl.vel, .5), t: 1.1 }); const g = grens[grens.length - 1]; if (MP.on) NET.send('nade', { p: arr(m.position), v: arr(g.v) });
}
function addWell(p, ghost) {
  const m = new THREE.Group(); m.add(new THREE.Mesh(GEO.well, wellMat));
  for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(GEO.rings[k], wellRing); r.rotation.set(1.2 + k * .25, k * .4, 0); m.add(r); }
  m.position.copy(p); scene.add(m); wells.push({ m, t: 3.2, ghost }); SFX.well(p);
}
function addStrike(p, ghost) {
  const m = new THREE.Mesh(GEO.strike, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, .9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  m.position.copy(p); m.position.y += 80; m.scale.set(.05, 1, .05); scene.add(m); strikes.push({ m, p, t: .9, ghost }); SFX.alarm(p);
}
function updateGadgets(dt) {
  updateCuts(dt);
  for (let i = grens.length - 1; i >= 0; i--) {
    const g = grens[i], p = g.m.position; g.v.y -= G.grav * dt; const sp = g.v.length(), d = v1.copy(g.v).divideScalar(sp || 1), t = rayBoxes(p, d, sp * dt + .15);
    burst(p, 0x9a5cff, 1, 1, .12, .3); let stick = t < sp * dt + .15; for (const e of enemies) if (e.m.position.distanceTo(p) < e.T.r + .5) stick = true;
    if (!stick) p.addScaledVector(g.v, dt);
    if (stick || (g.t -= dt) < 0) {
      scene.remove(g.m); grens.splice(i, 1); if (g.ghost) continue; const c = p.clone(); c.y += 1.8; pushOut(c, .8); addWell(c, false); if (MP.on) NET.send('well', { p: arr(c) });
    }
  }
  for (let i = wells.length - 1; i >= 0; i--) {
    const w = wells[i], p = w.m.position; w.t -= dt; w.m.scale.setScalar(Math.min(1, (3.2 - w.t) * 5) * (1 + Math.sin(time * 20) * .05)); w.m.children.forEach((c, k) => { if (k) c.rotation.z += dt * (9 - k * 2); });
    for (let k = 0; k < 2; k++) { const o = V().randomDirection().multiplyScalar(rand(3, 8)), n = parts.length; burst(o.add(p), 0x9a5cff, 1, 0, .13, .5); const q = parts[parts.length - 1]; q.v.subVectors(p, q.p).multiplyScalar(2.6); }
    if (w.ghost && !(G.deadT > 0)) { const d = v2.subVectors(p, eyePos()), l = d.length(); if (l < 8) pl.vel.addScaledVector(d.divideScalar(l || 1), (1 - l / 9) * 46 * dt); }
    for (const b of bolts) { const d = v2.subVectors(p, b.m.position), l = d.length(); if (l < 9) b.v.addScaledVector(d.divideScalar(l || 1), 70 * dt); } // 弾の軌道も曲がる
    if (w.t <= 0) { scene.remove(w.m); wells.splice(i, 1); explode(p.clone(), 0x9a5cff, 2.2); if (w.ghost) continue; for (const e of [...enemies]) { const d = e.m.position.distanceTo(p) - e.T.r; if (d < 5) damageEnemy(e, (MP.on ? 110 : 170) * clamp(1.2 - d / 5, .2, 1), false, 4); } }
  }
  for (let i = strikes.length - 1; i >= 0; i--) {
    const s = strikes[i]; s.t -= dt;
    if (s.t > 0) { s.m.scale.set(.05, 1, .05); s.m.material.opacity = .5 + Math.sin(time * 40) * .4; continue; }
    if (!s.hit) { s.hit = true; SFX.beam(s.p); explode(s.p.clone(), 0xffc27a, 4); shake = 1; if (!s.ghost) for (const e of [...enemies]) { const d = Math.hypot(e.m.position.x - s.p.x, e.m.position.z - s.p.z) - e.T.r; if (d < 9) damageEnemy(e, 900 * clamp(1.3 - d / 9, .3, 1), false, 5); } }
    const k = Math.max(0, 1 + s.t / .8); s.m.scale.set(k, 1, k); s.m.material.opacity = k; if (s.t < -.8) { scene.remove(s.m); strikes.splice(i, 1); }
  }
  for (let i = corpses.length - 1; i >= 0; i--) {
    const c = corpses[i]; c.t -= dt; c.v.y -= G.grav * dt; const p = c.m.position; p.addScaledVector(c.v, dt); const y = p.y; pushOut(p, .35); if (p.y > y + .001) { c.v.y = Math.abs(c.v.y) * .35; c.v.x *= .7; c.v.z *= .7; c.spin.multiplyScalar(.5); }
    c.m.rotateX(c.spin.x * dt); c.m.rotateZ(c.spin.z * dt); if (c.t < .5) c.m.scale.setScalar(Math.max(.01, c.t * 2)); if (c.t <= 0) { scene.remove(c.m); corpses.splice(i, 1); }
  }
}
function callStrike() {
  if (!G.strike || G.deadT > 0 || MP.over) return; const d = camera.getWorldDirection(V()), o = camera.position; let t = rayBoxes(o, d, 80); for (const e of enemies) t = Math.min(t, enemyHit(o, d, e).t);
  G.strike = 0; G.safeT = 0; const p = o.clone().addScaledVector(d, t); addStrike(p, false); if (MP.on) NET.send('strike', { p: arr(p) }); banner('軌道砲 着弾まで 1 秒');
}
// ブレード: 近くの敵へ踏み込んで、前方をまとめて斬る。振り始めから 0.17 秒間、刃に触れた敵へ1回ずつ当たる
const asideOf = (e, o, d) => { let w = Infinity; for (const y of e.type === 'soldier' ? [.6, 0, -.6] : [0]) { const q = v2.copy(e.m.position).sub(o); q.y += y; const f = q.dot(d); if (f > 0) w = Math.min(w, Math.sqrt(Math.max(0, q.lengthSq() - f * f))); } return e.type === 'soldier' ? w : w - e.T.r * .7; }; // 照準の線から敵の体までの横のずれ。後ろの敵には当たらない
const reachOf = (e, o, d) => { if (e.net && (!e.alive || mate(e.net))) return null; const q = v1.subVectors(e.m.position, o), l = Math.max(0, q.length() - e.T.r * .5), a = q.normalize().dot(d); return l <= CFG.bladeLunge && canSee(o, e.m.position) ? { l, a, w: asideOf(e, o, d) } : null; };
function slash() {
  const w = WEAPONS[3]; if (time < G.nextShot || G.swap > .1 || G.deadT > 0 || MP.over) return; G.trigger = false; G.nextShot = time + w.rate; G.slashAt = time; G.slashS = -(G.slashS || -1); G.slashT = .17; G.slashed = new Set(); G.slashTo = null; SFX.slash(); if (MP.on) { G.safeT = 0; NET.send('act', 2); }
  const o = eyePos().clone(), d = camera.getWorldDirection(V()); let td = CFG.bladeLunge; for (const e of enemies) { const q = reachOf(e, o, d); if (q && q.l < td && q.a > .95) { td = q.l; G.slashTo = e; } }
}
function slashUpdate(dt) {
  if (!(G.slashT > 0)) return; G.slashT -= dt; if (G.deadT > 0 || !blade()) { G.slashT = 0; return; }
  const w = WEAPONS[3], o = eyePos().clone(), d = camera.getWorldDirection(V()), to = G.slashTo; let hit = null;
  if (to && enemies.includes(to)) { const q = V().subVectors(to.m.position, o); if (!G.zero) q.y = 0; const l = q.length(); if (l > 1.7) { q.divideScalar(l); const n = pl.vel.dot(q); if (n < 19) pl.vel.addScaledVector(q, 19 - n); } }
  for (const e of [...enemies]) { if (G.slashed.has(e)) continue; const q = reachOf(e, o, d); if (!q || q.l > CFG.bladeReach || q.w > CFG.bladeWide) continue; G.slashed.add(e); hit = e.m.position.clone(); addCut(hit.clone().addScaledVector(d, -.5), G.slashS > 0 ? .5 : -.36); burst(hit, w.color, 10, 7, .05, .3); burst(hit, 0xffffff, 8, 11, .03, .22); e.vel.addScaledVector(d, 4); damageEnemy(e, MP.on ? w.pvp : w.dmg, false, 6); }
  if (hit) { SFX.slashHit(); flash(hit, w.color, 30); shake = Math.max(shake, .28); }
}
function melee() {
  if (blade()) return slash();
  if (time - G.meleeAt < .6 || G.deadT > 0 || MP.over) return; G.meleeAt = time; SFX.swing(); const o = eyePos().clone(), d = camera.getWorldDirection(V()); let best = null, bd = 2.4;
  for (const e of enemies) { if (e.net && (!e.alive || mate(e.net))) continue; v1.subVectors(e.m.position, o); const l = v1.length() - e.T.r * .5; if (l < bd && asideOf(e, o, d) < CFG.bladeWide && canSee(o, e.m.position)) { bd = l; best = e; } }
  if (best) { G.safeT = 0; pl.vel.addScaledVector(d, 3); best.vel.addScaledVector(d, 6); damageEnemy(best, MP.on ? 60 : 150, false, 3); SFX.punch(); shake = Math.max(shake, .25); }
}
const hp0 = V();
function enemyHit(o, d, e) { // 歩兵は頭・胴・脚に分けて判定
  const p = e.m.position; if (e.type !== 'soldier') return { t: raySphere(o, d, p, e.T.r), head: false };
  const at = y => hp0.set(0, y, 0).applyQuaternion(e.m.quaternion).add(p), h = raySphere(o, d, at(.6), .25), b = Math.min(raySphere(o, d, at(0), .4), raySphere(o, d, at(-.45), .3), raySphere(o, d, at(-.85), .27));
  return h <= b ? { t: h, head: true } : { t: b, head: false };
}
function rocketBlast(r) {
  if (r.ghost) return; const p = r.m.position; explode(p.clone(), 0x8dff7a, 1.9); if (MP.on) NET.send('boom', { p: arr(p) });
  for (const e of [...enemies]) { const d = e.m.position.distanceTo(p) - e.T.r; if (d < 6) damageEnemy(e, r.dmg * clamp(1.15 - d / 6, .2, 1), false, 2); }
  const d = eyePos().distanceTo(p); if (d < 4.5) { hurt(18 * (1 - d / 4.5), p); pl.vel.addScaledVector(v1.subVectors(eyePos(), p).normalize(), 9 * (1 - d / 5)); }
}

// ───────── 1フレームの更新 ─────────
function update(dt) {
  time += dt;
  updateGravity(dt); if (MP.on) mpUpdate(dt); updateUnder(dt); if (state !== 'play') return; if (!(G.deadT > 0) && !MP.over) { const n = clamp(Math.ceil(pl.vel.length() * dt / .4), 1, 5); for (let i = 0; i < n; i++) movePlayer(dt / n); } /* 速いときも壁を抜けない */ slashUpdate(dt); updateGadgets(dt);
  G.spr += ((G.sprint ? 1 : 0) - G.spr) * (1 - Math.exp(-13 * dt));
  // 武器
  const w = WEAPONS[G.weapon];
  if (G.reload > 0 && (G.reload -= dt) <= 0) { G.reload = 0; const n = Math.min(w.mag - G.ammo[G.weapon], G.res[G.weapon]); G.ammo[G.weapon] += n; G.res[G.weapon] -= n; }
  if (G.deadT > 0) { /* 復活待ち */ } else if (mouse.l) fire(); else if (G.ammo[G.weapon] === 0 && time > G.nextShot) reload();
  G.recoil *= Math.exp(-9 * dt); G.swap = Math.max(0, G.swap - dt); if ((G.muz -= dt) < 0) muzzle.visible = false;
  // 回復
  if (!(G.deadT > 0) && time - G.hurtAt > CFG.regenDelay) G.hp = Math.min(CFG.hp, G.hp + CFG.regen * dt);
  if (G.comboT > 0 && (G.comboT -= dt) <= 0) G.combo = 0;
  // ウェーブ
  if (MP.on) { /* 対戦中はウェーブなし */ }
  else if (G.breakT > 0) { if ((G.breakT -= dt) <= 0) startWave(); }
  else if (G.queue.length) { if ((G.spawnT -= dt) <= 0 && enemies.length < 14) { spawn(G.queue.shift()); G.spawnT = Math.max(.35, 1.1 - G.wave * .06); } }
  else if (!enemies.length) { G.breakT = 5; G.score += G.wave * 250; G.res[2] += 3; banner(`ウェーブ ${G.wave} クリア`); SFX.item(); }
  updateEnemies(dt); if (state !== 'play') return;
  // 敵弾
  const head = eyePos();
  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i], p = b.m.position, sp = b.v.length(), d = v1.copy(b.v).divideScalar(sp), step = sp * dt;
    const wall = rayBoxes(p, d, step);
    // 頭と胴の2つの球で判定
    const t = Math.min(raySphere(p, d, head, .42), raySphere(p, d, v2.set(pl.pos.x, pl.pos.y + .8, pl.pos.z), .55));
    if (t <= step && t <= wall) { const from = p.clone().addScaledVector(b.v, -1); scene.remove(b.m); bolts.splice(i, 1); hurt(b.dmg, from); if (state !== 'play') return; continue; }
    if (wall < step || (b.t -= dt) < 0) { if (wall < step) burst(p, b.m.material.color, 5, 4, .1, .3); scene.remove(b.m); bolts.splice(i, 1); continue; }
    p.addScaledVector(b.v, dt);
  }
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i], p = r.m.position, sp = r.v.length(), d = v1.copy(r.v).divideScalar(sp), step = sp * dt;
    let t = rayBoxes(p, d, step); for (const e of enemies) t = Math.min(t, raySphere(p, d, e.m.position, e.T.r + .25));
    p.addScaledVector(d, Math.min(t, step)); burst(p, 0x8dff7a, 1, 1, .2, .3);
    if (t < step || (r.t -= dt) < 0) { scene.remove(r.m); rockets.splice(i, 1); rocketBlast(r); if (state !== 'play') return; }
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]; it.m.rotation.y += dt * 2; it.m.visible = it.t > 5 || Math.sin(it.t * 14) > 0;
    const got = Math.hypot(it.m.position.x - pl.pos.x, it.m.position.z - pl.pos.z) < 1.5 && Math.abs(it.m.position.y - pl.pos.y - .9) < 1.8;
    if (got) { SFX.item(); if (it.kind === 'grav') { G.nades = Math.min(4, G.nades + 1); banner('重力グレネード +1'); } else { G.res[2] += 3; banner('プラズマ弾 +3'); } }
    if (got || (it.t -= dt) < 0) { scene.remove(it.m); items.splice(i, 1); }
  }
}
function effects(dt) {
  if (dt > 0) for (const e of enemies) if (e.type === 'soldier' && e.m.visible) { // 足音・跳ぶ音・着地。しゃがみ歩きはほとんど聞こえず、走ると遠くまで届く
    const p = e.m.position, l = e.stepP ??= p.clone(), dx = Math.hypot(p.x - l.x, p.z - l.z), dy = p.y - l.y, far = dx + Math.abs(dy) > 2, sp = far ? 0 : Math.hypot(dx, dy) / dt, m = e.net && mate(e.net) ? .3 : 1; l.copy(p); e.hv = (e.hv || 0) + (sp - (e.hv || 0)) * (1 - Math.exp(-9 * dt));
    const b = e.buf, on = !G.zero && (e.net ? !!(b[1] || b[0])?.f && !!((b[1] || b[0]).f & 1) : !!e.ground), low = e.net && !!((b[1] || b[0])?.f & 2);
    if (far) { e.onG = on; e.stepD = 0; continue; }
    if (on) { e.stepD = (e.stepD || 0) + dx; if (e.stepD > (e.hv > 8 ? 2.7 : 2.2)) { e.stepD = 0; SFX.foeStep(p, (low ? .1 : clamp(e.hv / 7, .55, 1.4)) * m); } }
    if (!G.zero && e.onG !== undefined && on !== e.onG) { if (on) { if (e.airT > .3) SFX.foeLand(p, .8 * m); } else e.airT = 0; } if (!on) { const a = e.airT || 0; e.airT = a + dt; if (a <= .12 && e.airT > .12 && dy > 0 && !G.zero) SFX.foeJump(p, .45 * m); } e.onG = on;
  }
  updateParts(dt);
  for (const l of lights) l.intensity *= Math.exp(-11 * dt);
  for (let i = beams.length - 1; i >= 0; i--) { const b = beams[i]; b.t -= dt; b.m.material.opacity = Math.max(0, b.t / .07); if (b.t <= 0) { scene.remove(b.m); b.m.material.dispose(); beams.splice(i, 1); } }
  for (let i = waves.length - 1; i >= 0; i--) { const q = waves[i]; q.t += dt * 2.8; q.m.scale.setScalar(.2 + q.size * Math.sqrt(q.t)); q.m.material.opacity = .4 * Math.max(0, 1 - q.t); if (q.t >= 1) { scene.remove(q.m); q.m.material.dispose(); waves.splice(i, 1); } }
  for (const r of rocks) { const s = r.userData.spin; r.rotation.x += s.x * dt; r.rotation.y += s.y * dt; }
  shake *= Math.exp(-6 * dt);
}
function placeCamera(dt) {
  G.stepUp = (G.stepUp || 0) * Math.exp(-14 * dt);
  pl.eye = pl.low ? .95 : 1.6; G.eyeH += (pl.eye - G.eyeH) * (1 - Math.exp(-16 * dt)); G.tilt = (G.tilt || 0) + ((G.slideT > 0 ? .07 : G.zero ? clamp((pl.vel.z * Math.sin(pl.yaw) - pl.vel.x * Math.cos(pl.yaw)) * .005, -.09, .09) : 0) - (G.tilt || 0)) * (1 - Math.exp(-8 * dt));
  const sp = Math.hypot(pl.vel.x, pl.vel.z); if (G.ground) { const a = Math.floor(G.bob * 1.6 / Math.PI / 2 + .25); G.bob += sp * dt * 1.15; if (state === 'play' && !(G.deadT > 0) && G.slideT <= 0 && sp > 1.5 && Math.floor(G.bob * 1.6 / Math.PI / 2 + .25) !== a) SFX.step(pl.low ? .1 : G.sprint ? .34 : .22); }
  camera.position.set(pl.pos.x, pl.pos.y + G.eyeH - G.stepUp + Math.sin(G.bob * 1.6) * .028 * Math.min(1, sp / 8), pl.pos.z);
  camera.rotation.set(pl.pitch + rand(-1, 1) * shake * .03, pl.yaw + rand(-1, 1) * shake * .03, G.tilt + rand(-1, 1) * shake * .03);
  G.zoom += ((ads() ? 1 : 0) - G.zoom) * (1 - Math.exp(-19 * dt));
  const fov = vfov() * (1 - G.zoom * WEAPONS[G.weapon].zoom / 78) + G.spr * 4 + (time - G.dashAt < .2 ? 6 : 0); if (Math.abs(fov - camera.fov) > .05) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-18 * dt)); camera.updateProjectionMatrix(); }
  const vk = tanHalf(camera.fov) / tanHalf(VM_FOV); vm.scale.set(vk, vk, 1);
  sky.position.copy(camera.position);
  const rl = G.reload > 0 ? Math.sin(Math.PI * (1 - G.reload / WEAPONS[G.weapon].reload)) : 0;
  trail.visible = false; const blink = MP.on && !MP.over && time < G.safeT && !blinkOn();
  guns.forEach((g, i) => {
    g.visible = i === G.weapon && !blink && state !== 'menu' && !(G.deadT > 0); if (!g.visible) return;
    if (i === 3) return drawBlade(g);
    const z = G.zoom, ml = clamp(1 - (time - G.meleeAt) / .32, 0, 1), ms = Math.sin(ml * Math.PI), bob = 1 - z * .85, run = G.spr;
    g.position.set((.2 + Math.cos(G.bob * .8) * (.008 + run * .03)) * (1 - z) - run * .05, -.19 * (1 - z) + WEAPONS[i].adsY * .8 * z - rl * .14 - G.swap * .8 - run * .05 + Math.sin(G.bob * 1.6) * (.006 + run * .012) * bob, -.5 - z * .06 + G.recoil * (.07 - z * .04) - ms * .3);
    g.rotation.set(G.recoil * .09 * (1 - z * .9) - rl * .7 - run * .25, run * .7 + ms * 1, rl * .35 + ms * .5);
  });
  muzzle.position.set(.2 - G.zoom * .2, -.15 + G.zoom * .04, -.95);
}

// 刃の向き D と、刃先が進む向き T から姿勢を作る
const bD = V(), bT = V(), bX = V(), bM = new THREE.Matrix4(), bQ = new THREE.Quaternion(), bQ2 = new THREE.Quaternion(), bP = V(), bP2 = V(), ARM0 = V(.19, -.42, .665).normalize();
const bladeQ = (D, T, q) => { bX.crossVectors(T, D).normalize(); T.crossVectors(D, bX).normalize().negate(); return q.setFromRotationMatrix(bM.makeBasis(bX, D, T)); };
const SWING = [[.42, .2, 2.95], [-.3, 2.95, .12]]; // 右上から左下、次は左上から右下。[軌道の傾き, 始まりの角度, 終わりの角度]
function swingAt(k, s, pos, q) { // 振りの k(0〜1) のときの手の位置と姿勢
  const [f, a0, a1] = SWING[s > 0 ? 0 : 1], a = a0 + (a1 - a0) * k, c = Math.cos(a), n = Math.sin(a), d = a1 > a0 ? 1 : -1; // R: 右、F: 奥の少し上
  bD.set(c * Math.cos(f), c * Math.sin(f) + n * .36, -n * .93).normalize(); bT.set(-n * Math.cos(f), -n * Math.sin(f) + c * .36, -c * .93).multiplyScalar(d);
  pos.set(.13, -.27, -.36).addScaledVector(bD, .2); return bladeQ(bD, bT, q);
}
function drawBlade(g) { // 構えと振り。交互に振る
  const t = time - (G.slashAt ?? -9), s = G.slashS || 1, T = .17, e = x => 1 - (1 - clamp(x / T, 0, 1)) ** 2.4, w = clamp(t / .025, 0, 1) * (1 - THREE.MathUtils.smoothstep(t, .21, .4)), run = G.spr, sw = G.swap;
  bD.set(.1 - run * .5, .9 - run * .25, -.42 - run * .1).normalize(); bT.set(-.8, .05, -.6); bladeQ(bD, bT, g.quaternion); // 構え: 右手に立てて持ち、刃の広い面をこちらに見せる
  g.position.set(.37 + Math.cos(G.bob * .8) * (.007 + run * .025), -.31 - sw * .9 - run * .03 + Math.sin(G.bob * 1.6) * (.006 + run * .014) + Math.sin(time * 1.7) * .002, -.56);
  if (w > 0) { swingAt(e(t), s, bP, bQ); g.position.lerp(bP, w); g.quaternion.slerp(bQ, w); }
  if (bladeArm) { bP.set(.62, -.85, .12).sub(g.position).normalize(); bladeArm.quaternion.setFromUnitVectors(ARM0, bP).premultiply(bQ2.copy(g.quaternion).invert()); } // 前腕はいつも右下から出す
  const fl = 1 + Math.sin(time * 31) * .05 + Math.sin(time * 47) * .04 + (t < .25 ? .9 : 0); for (const m of bladeGlow) m.material.color.setScalar(fl);
  if (t < .3) { // 軌跡は、刃が実際に通った場所をつないで描く
    trail.visible = true; const p = trail.geometry.attributes.position, end = Math.min(t, T); for (let i = 0; i <= ARC; i++) { swingAt(e(Math.max(0, end - i / ARC * .13)), s, bP, bQ); bP2.set(0, .2, -.03).multiplyScalar(.8).applyQuaternion(bQ).add(bP); p.setXYZ(i * 2, bP2.x, bP2.y, bP2.z); bP2.set(0, ...bladeTip).multiplyScalar(.8).applyQuaternion(bQ).add(bP); p.setXYZ(i * 2 + 1, bP2.x, bP2.y, bP2.z); }
    p.needsUpdate = true; trail.material.uniforms.a.value = clamp(t / .02, 0, 1) * (1 - clamp((t - T * .8) / (.3 - T * .8), 0, 1)) ** 1.4; trail.material.uniforms.seed.value = (G.slashAt || 0) % 50;
  }
}

// ───────── 画面表示 ─────────
let crossAt = null; // 照準を最後に描いたときの広がり。null なら描き直す
const radar = $('radar').getContext('2d'), earC = $('ears').getContext('2d'); let earOn = false;
function drawEars(dt) { // 音がした向きを、照準のまわりの弧で示す(設定で入れたときだけ)
  if (!S.sview) ears.length = 0; if (!ears.length && !earOn) return; const c = earC; c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 420, 420); earOn = ears.length > 0; c.lineCap = 'round';
  for (let i = ears.length - 1; i >= 0; i--) { const q = ears[i]; if ((q.t -= dt) <= 0) { ears.splice(i, 1); continue; } const a = Math.atan2(q.p.x - pl.pos.x, -(q.p.z - pl.pos.z)) + pl.yaw - Math.PI / 2, w = .1 + q.v * .12; c.globalAlpha = clamp(q.t * 2, 0, 1) * (.35 + q.v * .65); c.strokeStyle = q.c; c.lineWidth = 3 + q.v * 5; c.beginPath(); c.arc(210, 210, 185, a - w, a + w); c.stroke(); } c.globalAlpha = 1;
}
let bannerT = 0, feedT = 0;
function feed(pts, label) { $('feed').innerHTML = `<b>${pts}</b> ${label}`; $('feed').style.opacity = 1; feedT = 1.2; }
function banner(s) { $('banner').textContent = s; $('banner').style.opacity = 1; bannerT = 1.8; }
const memo = {}; // 変わったときだけ書き換える(毎コマの文字の組み直しを避ける)
const hudEl = id => memo[id] ??= (e => { const old = {}, o = { style: e.style, get innerHTML() { return e.innerHTML; }, set innerHTML(v) { e.innerHTML = v; }, set hidden(v) { if (e.hidden !== v) e.hidden = v; }};
  for (const k of ['textContent', 'className']) Object.defineProperty(o, k, { get: () => e[k], set: v => { v = String(v); if (old[k] !== v) e[k] = old[k] = v; } }); return o; })(document.getElementById(id));
function hud(dt) {
  const $ = hudEl;
  if ((bannerT -= dt) < 0) $('banner').style.opacity = 0;
  const w = WEAPONS[G.weapon], pc = v => clamp(v * 100, 0, 100) + '%';
  { const on = MP.on && !MP.over && !(G.deadT > 0) && time < G.safeT; $('prot').hidden = !on; if (on) { const l = G.safeT - time; $('prot-t').textContent = l.toFixed(1); $('b-prot').style.width = pc(l / PVP.protect); } }
  $('b-hp').style.width = $('b-hp2').style.width = pc(G.hp / CFG.hp); { const q = G.hp / CFG.hp, k = q <= .3 ? 'crit' : q <= .6 ? 'warn' : ''; if ($('vitals').className !== k) $('vitals').className = k; $('hp-st').textContent = q <= .3 ? '危険' : q <= .6 ? '損傷' : '正常'; }
  $('b-grav').style.width = G.wave || MP.on ? pc(G.gT / (G.zero ? CFG.zeroTime : CFG.lowTime)) : '100%';
  $('grav').className = G.zero ? 'zero' : ''; $('gname').textContent = G.zero ? '無重力' : '低重力'; $('gnum').textContent = (G.grav / 9.8).toFixed(1) + 'G';
  $('gnext').textContent = G.wave || MP.on ? (G.zero ? '重力が戻るまで ' : '無重力まで ') + Math.ceil(G.gT) + ' 秒' : '';
  $('nades').textContent = G.nades; $('strike').textContent = G.strike ? '使用可能' : (n => `あと ${n - G.streak % n} ${MP.on ? '人' : '機'}`)(MP.on ? PVP.streak : CFG.streak); $('strike').className = G.strike ? 'on' : '';
  if ((feedT -= dt) < 0) $('feed').style.opacity = 0; $('cross').style.opacity = S.x.o * clamp(1 - G.zoom * 1.6 - G.spr, 0, 1);
  $('hp').textContent = Math.ceil(G.hp);
  $('score').textContent = MP.on ? (MP.players.get(NET.id)?.k ?? 0) : G.score.toLocaleString(); $('combo').textContent = G.combo > 1 ? `${G.combo} 連続 ×${G.combo}` : '';
  $('wave').textContent = MP.on ? mpTop() : G.wave ? `ウェーブ ${G.wave}` : ''; $('left').textContent = MP.on ? mpClock() : G.breakT > 0 ? `次の襲来まで ${Math.ceil(G.breakT)} 秒` : `残り ${enemies.length + G.queue.length} 機`;
  $('wname').textContent = w.name; $('ammo').textContent = w.blade ? '−' : G.ammo[G.weapon]; $('mag').className = G.reload > 0 ? 're' : !w.blade && G.ammo[G.weapon] <= w.mag * .25 ? 'low' : ''; $('mag').style.setProperty('--n', w.blade ? 1 : w.mag); $('b-mag').style.width = pc(G.reload > 0 ? 1 - G.reload / w.reload : w.blade ? 1 : G.ammo[G.weapon] / w.mag); $('reserve').textContent = w.blade ? '速度アップ中' : '/ ' + (w.reserve === Infinity ? '∞' : G.res[G.weapon]);
  const slots = WEAPONS.map((q, i) => i === G.weapon ? `<b>${slotKey(i)}</b>` : slotKey(i)).join('  '); if ($('slots').innerHTML !== slots) $('slots').innerHTML = slots;
  { const q = Math.round((G.recoil * 9 + (G.weapon === 1 ? 9 : 0) - G.zoom * 3) * 2) / 2; if (q !== crossAt) { crossAt = q; drawCross(document.getElementById('cross'), S.x, q); } }
  for (const q of dnums) { q.t -= dt; const on = q.t > 0 && (dnumV.copy(q.p).setY(q.p.y + .9 + (.8 - q.t) * .7).project(camera), dnumV.z < 1); q.el.style.opacity = on ? clamp(q.t * 3, 0, 1) : 0; if (on) q.el.style.transform = `translate(${((dnumV.x + 1) * innerWidth / 2 + q.x).toFixed(1)}px,${((1 - dnumV.y) * innerHeight / 2).toFixed(1)}px)`; }
  drawEars(dt);
  G.hitT = Math.max(0, G.hitT - dt); $('hit').style.opacity = G.hitT > 0 ? 1 : 0;
  G.vig = Math.max(0, G.vig - dt * 2); $('vignette').style.opacity = Math.max(G.vig * .8, (1 - G.hp / CFG.hp) * .85);
  G.dirT = Math.max(0, G.dirT - dt); $('dmgdir').style.opacity = G.dirT;
  if (G.dirT > 0) { const a = Math.atan2(G.dirFrom.x - pl.pos.x, -(G.dirFrom.z - pl.pos.z)); $('dmgdir').style.transform = `rotate(${a + pl.yaw}rad)`; }
  const boss = enemies.find(e => e.type === 'boss'); $('boss').hidden = !boss; if (boss) $('b-boss').style.width = pc(boss.hp / boss.max);
  // レーダー(上が正面)
  const r = radar; r.setTransform(2, 0, 0, 2, 0, 0); r.clearRect(0, 0, 150, 150); r.lineWidth = 1; r.fillStyle = '#04141cb0'; r.beginPath(); r.arc(75, 75, 70, 0, 7); r.fill();
  { const a = (performance.now() / 1400) % (Math.PI * 2), g = r.createConicGradient(a, 75, 75); g.addColorStop(0, '#53e6ff00'); g.addColorStop(.8, '#53e6ff00'); g.addColorStop(1, '#53e6ff55'); r.fillStyle = g; r.beginPath(); r.arc(75, 75, 70, 0, 7); r.fill(); }
  r.strokeStyle = '#53e6ff50'; for (const q of [23, 46]) { r.beginPath(); r.arc(75, 75, q, 0, 7); r.stroke(); } r.beginPath(); r.moveTo(75, 5); r.lineTo(75, 145); r.moveTo(5, 75); r.lineTo(145, 75); r.stroke();
  r.strokeStyle = '#7deeff'; r.lineWidth = 2; for (let i = 0; i < 4; i++) { r.beginPath(); r.arc(75, 75, 72, i * Math.PI / 2 + .25, (i + 1) * Math.PI / 2 - .25); r.stroke(); }
  const s = Math.sin(pl.yaw), c = Math.cos(pl.yaw);
  const dot = (p, color, size) => { let dx = p.x - pl.pos.x, dz = p.z - pl.pos.z; let x = dx * c - dz * s, y = dx * s + dz * c; const l = Math.hypot(x, y), k = Math.min(1.25, 68 / (l || 1)); r.fillStyle = color; r.beginPath(); r.arc(75 + x * k, 75 + y * k, size, 0, 7); r.fill(); };
  for (const e of enemies) if (!e.net || (e.alive && (mate(e.net) || (G.zero && e.m.position.y < CFG.underY + 1.1)))) dot(e.m.position, '#' + new THREE.Color(e.T.color).getHexString(), { boss: 7, heavy: 5 }[e.type] || 3.5);
  for (const it of items) dot(it.m.position, '#fff', 2.5);
  r.fillStyle = '#fff'; r.beginPath(); r.moveTo(75, 69); r.lineTo(79, 80); r.lineTo(71, 80); r.fill();
}

// ───────── 操作とメニュー ─────────
const view = $('view');
let relock = 0;
let rawMouse = true, lastMx = 0, lastMt = 0; // rawMouse: Windows の補正を通さない入力が使えているか
function lock() {
  clearTimeout(relock);
  let p; try { p = view.requestPointerLock({ unadjustedMovement: true }); } catch { rawMouse = false; p = view.requestPointerLock?.(); } // Windows のポインター加速を通さない
  p?.catch?.(e => { if (e.name === 'NotSupportedError') { rawMouse = false; return view.requestPointerLock(); } relock = setTimeout(() => { if (state === 'play' && !MP.menu && !document.pointerLockElement) view.requestPointerLock({ unadjustedMovement: true })?.catch?.(e => { if (e.name === 'NotSupportedError') { rawMouse = false; view.requestPointerLock(); } }); }, 1300); }); // Esc 直後は拒否されるため再試行
}
// キーの割り当て。中では元のキー名で扱い、ここで置き換える
const ACTIONS = { KeyW: '前へ', KeyS: '後ろへ', KeyA: '左へ', KeyD: '右へ', Space: 'ジャンプ', ShiftLeft: 'スプリント・ダッシュ', KeyC: 'しゃがむ・スライディング', KeyR: 'リロード', KeyV: '近接攻撃', KeyG: '重力グレネード', KeyF: '軌道砲', Digit1: '武器1 アサルトライフル', Digit2: '武器2 ショットガン', Digit3: '武器3 プラズマランチャー', Digit4: '武器4 プラズマブレード' };
const PAIR = { ShiftRight: 'ShiftLeft', ControlLeft: 'KeyC', ControlRight: 'KeyC' };
const keyName = c => ({ Space: 'Space', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', AltLeft: '左Alt', AltRight: '右Alt', CapsLock: 'CapsLock', Mouse1: 'ホイール押し', Mouse3: 'サイドボタン(戻る)', Mouse4: 'サイドボタン(進む)' })[c] || c.replace(/^(Key|Digit)/, '').replace('Arrow', '矢印');
const slotKey = i => { const c = S.bind['Digit' + (i + 1)]; return !c ? i + 1 : { Mouse1: 'M3', Mouse3: 'M4', Mouse4: 'M5' }[c] || keyName(c); }; // 画面の右下に出す、武器のキー
function realKey(c) { for (const a in ACTIONS) if (S.bind[a] === c) return a; const o = ACTIONS[c] ? c : PAIR[c]; return o && S.bind[o] ? '' : c; }
// 試合中なのにマウスをつかめていないときは、そのことを画面に出し、クリックかキーで戻れるようにする
let freeAt = 0; const canLock = !!view.requestPointerLock;
function checkLock(now) {
  const free = canLock && state === 'play' && !MP.menu && !MP.over && !document.pointerLockElement; if (!free) freeAt = 0; else if (!freeAt) freeAt = now;
  const show = free && now - freeAt > 400; if ($('back').hidden === show) { $('back').hidden = !show; if (show) { clearInput(); note('マウスをつかめなかった'); } }
}
$('back').addEventListener('mousedown', e => { e.preventDefault(); lock(); });
// 止まった原因をあとで調べられるように、このブラウザーの中にだけ残す
const notes = (() => { try { const l = JSON.parse(localStorage.getItem('spacefps.log') || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } })();
function note(t) { const d = new Date(), at = `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, s = String(t).slice(0, 160); if (notes.some(n => n[0] === at && n[1] === s)) return; notes.unshift([at, s]); notes.length = Math.min(notes.length, 12); try { localStorage.setItem('spacefps.log', JSON.stringify(notes)); } catch {} drawNotes(); }
function drawNotes() { $('s-log').hidden = !notes.length; $('s-logt').textContent = notes.map(n => n.join('  ')).join('\n'); }
drawNotes();
let bad = 0;
function guard(f, name) { // 1か所で失敗しても、画面全体は止めない
  try { f(); return true; } catch (e) { console.error(e); note(`${name}: ${e?.message || e}`); return false; }
}
function rescue() { // 失敗が続くときは、固まったままにせずメニューへ戻す
  bad = 0; const m = '問題が起きたため、メニューに戻りました。もう一度始めてください。'; try { if (MP.on) mpQuit(m); else { reset(); state = 'over'; if (document.pointerLockElement) document.exitPointerLock(); showMenu('中断しました', m, 'もう一度'); } } catch (e) { console.error(e); state = 'menu'; if (document.pointerLockElement) document.exitPointerLock(); $('gl').hidden = false; } // 戻すこともできなければ、開き直してもらう
}
view.addEventListener('webglcontextlost', () => { note('映像の処理が止まった'); $('gl').hidden = false; pause(); });
view.addEventListener('webglcontextrestored', () => { $('gl').hidden = true; setTimeout(() => guard(() => { makeEnv(); applyGraphics(); sun.shadow.needsUpdate = true; }, '映像の復旧')); });
$('gl-re').onclick = () => { state = 'menu'; location.reload(); };
function clearInput() { for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; }
function begin() {
  initAudio(); if (state !== 'pause') reset();
  if (state !== 'pause') { feedT = 0; bannerT = 0; shake = 0; }
  state = 'play'; $('menu').hidden = true; $('hud').hidden = false; clearInput(); lock();
}
function showMenu(title, lead, btn) { $('title').textContent = title; $('lead').textContent = lead; $('go').textContent = btn; $('menu').hidden = false; $('p-main').hidden = false; $('p-set').hidden = $('p-net').hidden = true; showBest(); $('go').focus(); }
function pause() { if (state !== 'play') return; if (MP.on) { mpMenu(true); return; } state = 'pause'; clearInput(); if (document.pointerLockElement) document.exitPointerLock(); showMenu('一時停止', `ウェーブ ${G.wave}、スコア ${G.score.toLocaleString()}`, '続ける'); }
function gameOver() {
  state = 'over'; clearInput(); const rec = G.score > store.get('best', 0); if (rec) store.set('best', G.score);
  if (document.pointerLockElement) document.exitPointerLock();
  setTimeout(() => { if (state === 'over') showMenu('ゲームオーバー', `ウェーブ ${G.wave}、撃墜 ${G.kills}、スコア ${G.score.toLocaleString()}${rec ? '(自己ベスト更新)' : ''}${G.shots ? `、命中率 ${Math.round((G.hits || 0) / G.shots * 100)}%、ヘッドショット ${G.heads || 0}` : ''}`, 'もう一度'); }, 900);
  play('boom', .6);
}
function showBest() { const b = store.get('best', 0); $('best').textContent = b ? `自己ベスト ${b.toLocaleString()}` : ''; }
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) pause(); else if (document.pointerLockElement === view && (state !== 'play' || MP.menu)) document.exitPointerLock(); }); // メニューを開いた後に遅れてつかんだときは、すぐ放す
fsLost = pause; // 全画面が解除されたら止める
addEventListener('blur', () => { if (MP.on) clearInput(); else pause(); });
document.addEventListener('mousemove', e => {
  if (state !== 'play' || !document.pointerLockElement) return;
  // 速い振り向きは1回で 400 を超えるので、大きいだけでは捨てない。生の入力を使えない環境でだけ、直前と逆向きへ急に飛ぶ値(ブラウザの不具合)を捨てる
  if (!rawMouse && Math.abs(e.movementX) > 400 && e.movementX * lastMx < 0 && e.timeStamp - lastMt < 40) { lastMx = 0; return; } lastMx = e.movementX; lastMt = e.timeStamp;
  const z = tanHalf(camera.fov) / tanHalf(vfov()), k = degPerCount() * S.trim * Math.PI / 180 * (1 + (Math.min(1, z) * S.ads - 1) * G.zoom); pl.yaw -= e.movementX * k; pl.pitch = clamp(pl.pitch - e.movementY * k, -1.54, 1.54);
});
view.addEventListener('mousedown', e => {
  if (e.button === 1 || e.button > 2) { e.preventDefault(); if (state === 'play' && !MP.menu) press('Mouse' + e.button, false); return; }
  if (state !== 'play') return; if (!document.pointerLockElement) lock();
  if (e.button === 0) { mouse.l = true; G.trigger = true; } if (e.button === 2) mouse.r = S.adsT ? !mouse.r && !blade() : true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2 && !S.adsT) mouse.r = false; if (e.button === 1 || e.button > 2) { e.preventDefault(); const k = realKey('Mouse' + e.button); if (k) keys[k] = false; } });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (state === 'play') selectWeapon((G.weapon + (e.deltaY > 0 ? 1 : 3)) % 4); }, { passive: true });
const crouchKey = () => keys.KeyC || keys.ControlLeft || keys.ControlRight || (!G.zero && keys.stay); // stay: 切り替え式のしゃがみ
addEventListener('beforeunload', e => { if (state === 'play' && !MP.menu) { e.preventDefault(); e.returnValue = ''; } }); // Ctrl+W で誤って閉じるのを防ぐ
addEventListener('keydown', e => {
  if (state !== 'play' || MP.menu) return;
  if (e.code === 'Escape') { pause(); return; } if (!document.pointerLockElement && !e.repeat) lock();
  if (e.code === 'Tab' && MP.on) { e.preventDefault(); $('board').hidden = false; mpBoard(); return; }
  if (['Space', 'Tab', 'AltLeft', 'AltRight'].includes(e.code) || e.ctrlKey || /^(F1|F3|F5|F6|F7|F10)$/.test(e.code) || e.altKey && /^Arrow/.test(e.code)) e.preventDefault(); // Ctrl を押しながらの操作でブラウザの機能を動かさない
  press(e.code, e.repeat);
});
function press(code, repeat) {
  const c = realKey(code); if (!c) return; if (repeat) { keys[c] = true; return; }
  const shift = c.startsWith('Shift'); keys[c] = true;
  if (c === 'KeyC' || c.startsWith('Control')) { keys.slide = true; if (S.crT) { keys.stay = !keys.stay && !G.sprint && !G.zero; } }
  if (c === 'Space') { keys.jump = true; keys.stay = false; } if (shift) { keys.dash = true; keys.stay = false; if (S.adsT) mouse.r = false; }
  if (c === 'KeyG') throwNade(); if (c === 'KeyF') callStrike(); if (c === 'KeyV') melee(); if (c === 'KeyR') reload();
  if (/^Digit[1234]$/.test(c)) selectWeapon(+c[5] - 1);
}
addEventListener('keyup', e => { if (e.code === 'Tab' && !MP.over) $('board').hidden = true; const k = realKey(e.code); if (k) keys[k] = false; });
$('go').addEventListener('click', begin);
document.addEventListener('click', e => { if (e.target.closest?.('button')) { initAudio(); SFX.ui(); } }, true);
// ───────── 設定画面 ─────────
$('s-game').innerHTML = Object.entries(GAMES).map(([k, g]) => `<option value="${k}">${g.name}${g.ref ? '※参考値' : ''}</option>`).join('');
const fmt = (v, n = 2) => (+v.toFixed(n)).toString();
function applyGraphics() {
  renderer.shadowMap.enabled = true; sun.castShadow = S.shadow > 0; const z = [512, 1024, 2048, 4096][S.shadow];
  if (sun.shadow.mapSize.x !== z) { sun.shadow.mapSize.set(z, z); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  bloom.enabled = S.bloom; for (const t of [composer.renderTarget1, composer.renderTarget2]) if (t.samples !== S.aa) { t.samples = S.aa; t.dispose(); }
  rocks.forEach((m, i) => { m.visible = i < S.rocks; }); $('fps').hidden = !S.fps; resize();
}
function showSettings() {
  for (const k of ['foe', 'ear']) if (document.activeElement !== $('s-' + k)) $('s-' + k).value = S[k]; for (const k of ['sview', 'dnum', 'adsT', 'crT']) $('s-' + k).checked = S[k];
  crossAt = null; drawCross($('s-xprev'), S.x); if (!$('set-x').hidden) showCross();
  $('k-list').innerHTML = Object.entries(ACTIONS).map(([k, n]) => `<div class="row"><span>${n}</span><button class="sub small" data-bind="${k}">${binding === k ? 'キーを押す' : keyName(S.bind[k] || k) + (k === 'KeyC' && !S.bind[k] ? ' / Ctrl' : '')}</button></div>`).join(''); $('k-reset').hidden = !Object.keys(S.bind).length;
  for (const el of document.querySelectorAll('kbd[data-k]')) { const k = el.dataset.k, b = S.bind[k === 'KeyC2' ? 'KeyC' : k]; el.hidden = k === 'KeyC2' && !!b; if (b) el.textContent = keyName(b); else if (el.dataset.t) el.textContent = el.dataset.t; }
  const g = GAMES[S.game], c = cm360();
  $('s-game').value = S.game; $('s-vlabel').textContent = S.game === 'cm' ? '360° の距離(cm)' : 'そのゲームでの感度';
  for (const [id, v] of [['s-val', S.val], ['s-dpi', S.dpi], ['s-ads', S.ads], ['s-fov', S.fval], ['s-fovn', S.fval], ['s-vol', S.vol], ['s-scale', S.scale], ['s-shadow', S.shadow], ['s-aa', S.aa], ['s-rocks', S.rocks]]) if (document.activeElement !== $(id)) $(id).value = v;
  { const f = FOVS[S.fgame], fix = f.lo === f.hi; $('s-fgame').value = S.fgame; $('s-flabel').textContent = S.fgame === 'raw' ? '視野角' : 'そのゲームでの視野角'; $('s-fovn').disabled = fix; $('s-fov').hidden = fix;
    $('s-fnote').textContent = `${S.fgame === 'raw' ? '' : `横 ${fmt(S.fov, 1)}°(16:9)の見え方になります。`}${fix ? 'このタイトルは視野角が固定です。' : ''}${f.ref ? '調べた情報が少ないか食い違うため、参考値です。' : ''}`; }
  $('s-bloom').checked = S.bloom; $('s-fps').checked = S.fps; $('s-preset').value = S.preset;
  $('s-turn').innerHTML = `<b>${fmt(c / 2, 1)} cm</b> で振り向き(180°)<br><b>${fmt(c, 1)} cm</b> で1回転(360°)`;
  $('s-note').textContent = g.ref ? 'このタイトルは、計算サイトによって扱いが分かれる参考値です。ずれを感じたら、そのゲームで1回転に必要な距離を測り、「その他」で cm を入れてください。' : S.game === 'cm' ? 'ほかのゲームで1回転するのに必要なマウスの距離を、定規で測って入れてください。' : '';
  $('s-same').textContent = '同じ振り向き距離の感度:' + ['cod', 'apex', 'valorant', 'ow2'].filter(k => k !== S.game).map(k => `${GAMES[k].name.split(' /')[0]} は ${fmt(degPerCount() / GAMES[k].deg, 3)}`).join('、');
  $('s-trim').textContent = Math.abs(S.trim - 1) < .005 ? '補正なし' : `補正 ${fmt(S.trim * 100, 1)}%`; $('s-reset').hidden = S.trim === 1;
}
let binding = '', bindUp = 0; // 設定画面で押すのを待っているキー
function setBind(code) {
  const k = binding; binding = ''; bindUp = performance.now(); if (code && code !== 'Escape' && !/^(Tab|Meta.*|F\d+)$/.test(code)) {
    const old = S.bind[k] || k, other = Object.keys(ACTIONS).find(a => a !== k && (S.bind[a] || a) === code); // すでに使っているキーなら入れ替える
    const put = (a, c) => { if (a === c) delete S.bind[a]; else S.bind[a] = c; }; put(k, code); if (other) put(other, old);
  } changed();
}
$('k-list').onclick = e => { const b = e.target.closest('[data-bind]'); if (!b || performance.now() - bindUp < 250) return; binding = b.dataset.bind; showSettings(); };
addEventListener('keydown', e => { if (!binding) return; e.preventDefault(); e.stopImmediatePropagation(); setBind(e.code); }, true);
addEventListener('mousedown', e => { if (!binding) return; if (e.button === 1 || e.button > 2) { e.preventDefault(); setBind('Mouse' + e.button); } else if (!e.target.closest?.('[data-bind]')) setBind(''); }, true);
$('k-reset').onclick = () => { S.bind = {}; changed(); };
function changed() { saveSettings(); showSettings(); }
const num = (id, key, lo, hi) => { $(id).addEventListener('input', e => { const v = parseFloat(e.target.value); if (v >= lo && v <= hi) { S[key] = v; changed(); } }); $(id).addEventListener('blur', showSettings); };
num('s-val', 'val', .001, 1000); num('s-dpi', 'dpi', 50, 64000); num('s-ads', 'ads', .1, 3);
$('s-fgame').innerHTML = Object.entries(FOVS).map(([k, f]) => `<option value="${k}">${f.name}${f.ref ? '※参考値' : ''}</option>`).join('');
const fovRange = () => { const f = FOVS[S.fgame]; for (const id of ['s-fov', 's-fovn']) { $(id).min = f.lo; $(id).max = f.hi; } }; fovRange();
for (const id of ['s-fov', 's-fovn']) { $(id).addEventListener('input', e => { const v = parseFloat(e.target.value), f = FOVS[S.fgame]; if (v >= f.lo && v <= f.hi) { S.fval = v; S.fov = fovToH(S.fgame, v); changed(); } }); $(id).addEventListener('blur', showSettings); }
$('s-fgame').onchange = e => { // 今の見え方にいちばん近い、そのタイトルの数値にする
  S.fgame = e.target.value; const f = FOVS[S.fgame]; S.fval = clamp(Math.round(fovFromH(S.fgame, S.fov)), f.lo, f.hi); S.fov = fovToH(S.fgame, S.fval); fovRange(); changed();
};
$('s-game').onchange = e => { // 今の振り向き距離を保ったまま、選んだタイトルの数値に直す
  const d = degPerCount(), k = e.target.value; S.game = k; S.val = +(k === 'cm' ? 360 * 2.54 / (S.dpi * d) : d / GAMES[k].deg).toFixed(3); changed();
};
$('s-vol').oninput = e => { S.vol = volume = +e.target.value; setVolume(); changed(); };
$('s-foe').oninput = e => { S.foe = +e.target.value; setVolume(); changed(); };
$('s-ear').onchange = e => { S.ear = e.target.value; setVolume(); changed(); };
// 照準を作る画面
const XUI = [['o', '濃さ', .1], ['ll', '縦の線の長さ', 1], ['lw', '横の線の長さ', 1], ['t', '線の太さ', 1], ['g', '中央のすき間', 1], ['r', '傾き', 1], ['ol', '黒いふちの太さ', 1], ['dot', '中央の点', 1], ['cr', '円の大きさ', 1], ['ct', '円の太さ', 1], ['ps', '1マスの大きさ', 1]];
$('x-list').innerHTML = XUI.map(([k, n, st]) => `<label class="row" data-x="${k}"><span>${n}</span><span class="xval"><output></output><input type="range" data-xk="${k}" min="${XLIM[k][0]}" max="${XLIM[k][1]}" step="${st}"></span></label>`).join('');
const XPRE = { 十字: {}, 点: { ll: 0, lw: 0, dot: 4 }, 円と点: { ll: 0, lw: 0, dot: 3, cr: 14 }, T字: { up: 0 }, X字: { r: 45 }, 山形: { up: 0, dn: 0, lf: 1, rt: 1, g: 6, lw: 14, dot: 3 } };
$('x-pre').innerHTML = Object.keys(XPRE).map(k => `<button class="sub small" data-pre="${k}">${k}</button>`).join('');
$('x-pal').innerHTML = XPAL.map((c, i) => `<button data-pal="${i}" aria-label="${['消しゴム', '選んだ色', '白', '赤', 'オレンジ', '黄', '緑', '水色', 'ピンク'][i]}"></button>`).join('');
let xPen = 1, xUndo = [], xDraw = 0;
function showCross() {
  const x = S.x, d = x.m === 'd'; for (const e of document.querySelectorAll('[data-xk]')) { e.value = x[e.dataset.xk]; e.parentNode.firstChild.textContent = e.dataset.xk === 'o' ? Math.round(x.o * 100) + '%' : x[e.dataset.xk]; }
  for (const e of document.querySelectorAll('[data-x]')) e.hidden = !['o', 'ol'].includes(e.dataset.x) && (e.dataset.x === 'ps') !== d;
  for (const e of document.querySelectorAll('[data-xs]')) e.checked = !!x[e.dataset.xs]; $('x-parts').hidden = d; $('x-paint').hidden = !d; for (const b of document.querySelectorAll('[data-xm]')) b.setAttribute('aria-pressed', b.dataset.xm === x.m);
  if (document.activeElement !== $('x-col')) $('x-col').value = x.c; for (const b of document.querySelectorAll('[data-pal]')) { const i = +b.dataset.pal; b.style.background = i ? i === 1 ? x.c : XPAL[i] : ''; b.setAttribute('aria-pressed', i === xPen); }
  for (const [id, z] of [['x-real', 1], ['x-big', 3]]) { $(id).style.opacity = x.o; drawCross($(id), x, 0, z); } $('x-code').value = crossCode(x); $('x-undo').disabled = !xUndo.length; if (d) drawGrid();
}
function drawGrid() {
  const cv = $('x-grid'), c = cv.getContext('2d'), s = cv.width / XN, x = S.x; c.fillStyle = '#0a1a24'; c.fillRect(0, 0, cv.width, cv.width); c.fillStyle = '#53e6ff1c'; c.fillRect(12 * s, 0, s, cv.width); c.fillRect(0, 12 * s, cv.width, s);
  for (let i = 0; i < x.px.length; i++) if (+x.px[i]) { c.fillStyle = x.px[i] === '1' ? x.c : XPAL[x.px[i]]; c.fillRect(i % XN * s, Math.floor(i / XN) * s, s, s); }
  c.strokeStyle = '#53e6ff30'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i <= XN; i++) { c.moveTo(i * s, 0); c.lineTo(i * s, cv.width); c.moveTo(0, i * s); c.lineTo(cv.width, i * s); } c.stroke();
}
function setCross(o) { S.x = cleanCross({ ...S.x, ...o }); if (S.x.m === 'd' && !S.x.px) S.x.px = '0'.repeat(XN * XN); changed(); }
const keepUndo = () => { xUndo.push(S.x.px); if (xUndo.length > 50) xUndo.shift(); };
function paint(e) {
  const b = $('x-grid').getBoundingClientRect(), i = Math.floor((e.clientX - b.x) / b.width * XN), j = Math.floor((e.clientY - b.y) / b.height * XN); if (i < 0 || j < 0 || i >= XN || j >= XN) return;
  const a = [...S.x.px], v = String(xDraw === 2 ? 0 : xPen), M = XN - 1, h = $('x-mh').checked, w = $('x-mv').checked; for (const [p, q] of [[i, j], h && [M - i, j], w && [i, M - j], h && w && [M - i, M - j]].filter(Boolean)) a[q * XN + p] = v; const px = a.join(''); if (px !== S.x.px) { S.x.px = px; showCross(); }
}
$('x-grid').onpointerdown = e => { if (e.button !== 0 && e.button !== 2) return; e.preventDefault(); keepUndo(); xDraw = e.button === 2 ? 2 : 1; try { $('x-grid').setPointerCapture(e.pointerId); } catch {} paint(e); };
$('x-grid').onpointermove = e => { if (xDraw) for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) paint(q); };
$('x-grid').onpointerup = $('x-grid').onpointercancel = () => { if (xDraw) { xDraw = 0; changed(); } };
$('x-undo').onclick = () => { if (xUndo.length) setCross({ px: xUndo.pop() }); }; $('x-clear').onclick = () => { keepUndo(); setCross({ px: '0'.repeat(XN * XN) }); };
$('x-pal').onclick = e => { const b = e.target.closest('[data-pal]'); if (b) { xPen = +b.dataset.pal; showCross(); } };
$('x-list').oninput = e => setCross({ [e.target.dataset.xk]: +e.target.value }); $('x-col').oninput = e => setCross({ c: e.target.value });
for (const e of document.querySelectorAll('[data-xs]')) e.onchange = () => setCross({ [e.dataset.xs]: e.checked ? 1 : 0 }); for (const b of document.querySelectorAll('[data-xm]')) b.onclick = () => setCross({ m: b.dataset.xm });
$('x-pre').onclick = e => { const b = e.target.closest('[data-pre]'); if (b) setCross({ ...XDEF, c: S.x.c, o: S.x.o, px: S.x.px, ...XPRE[b.dataset.pre] }); };
$('x-copy').onclick = async () => { try { await navigator.clipboard.writeText($('x-code').value); $('x-msg').textContent = 'コピーしました。'; } catch { $('x-code').select(); $('x-msg').textContent = 'コードを選びました。Ctrl+C でコピーしてください。'; } };
$('x-load').onclick = () => { const x = readCross($('x-in').value); if (!x) { $('x-msg').textContent = 'このコードは読み込めません。XH1- から最後まで貼ってください。'; return; } keepUndo(); S.x = x; setCross({}); $('x-in').value = ''; $('x-msg').textContent = '読み込みました。'; };
const openCross = on => { $('set-main').hidden = on; $('set-x').hidden = !on; $('x-msg').textContent = ''; if (on) showCross(); else drawCross($('s-xprev'), S.x); $('menu').scrollTop = 0; (on ? $('x-close') : $('s-xopen')).focus({ preventScroll: true }); };
$('s-xopen').onclick = () => openCross(true); $('x-close').onclick = () => openCross(false);
for (const k of ['sview', 'dnum', 'adsT', 'crT']) $('s-' + k).onchange = e => { S[k] = e.target.checked; mouse.r = keys.stay = false; changed(); };
let tryT = 0;
$('s-try').onclick = () => { // 足音をまわりに置いて、向きの聞こえ方を確かめる
  initAudio(); clearInterval(tryT); let i = 0; const say = $('s-tryt'), step = () => {
    if (i >= 16) { clearInterval(tryT); say.textContent = ''; return; } const q = i++ >> 1, a = q % 4 * Math.PI / 2; updateListener(); const m = camera.matrixWorld.elements, s = Math.sin(a), c = Math.cos(a), k = q > 3 ? 14 : 4;
    const w = V(m[12] + (m[0] * s - m[8] * c) * k, m[13] + (m[1] * s - m[9] * c) * k, m[14] + (m[2] * s - m[10] * c) * k); say.textContent = `${q > 3 ? '遠く' : '近く'}の${['前', '右', '後ろ', '左'][q % 4]}`;
    SOUND.play('foestep', { v: 1 / (1 + (k / 10) ** 1.5), pos: arr(w), side: [0, 1, 0, -1][q % 4], foe: true, cut: 20000 * Math.exp(-k / 45) * (q % 4 === 2 ? S.ear === 'sp' ? .28 : .55 : 1), jit: .05 });
  }; step(); tryT = setInterval(step, 420);
};
$('s-vol').onchange = () => { initAudio(); SFX.shot[0](); }; // 音量を試し聞き
$('s-preset').onchange = e => { S.preset = e.target.value; Object.assign(S, PRESETS[S.preset]); applyGraphics(); changed(); };
for (const [id, key] of [['s-scale', 'scale'], ['s-shadow', 'shadow'], ['s-aa', 'aa'], ['s-rocks', 'rocks'], ['s-bloom', 'bloom']]) $(id).onchange = e => {
  S[key] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; S.preset = Object.keys(PRESETS).find(p => Object.entries(PRESETS[p]).every(([a, b]) => S[a] === b)) || 'custom'; applyGraphics(); changed();
};
$('s-fps').onchange = e => { S.fps = e.target.checked; applyGraphics(); changed(); };
$('s-open').onclick = $('n-set').onclick = () => { $('p-main').hidden = $('p-net').hidden = true; $('p-set').hidden = $('set-main').hidden = false; $('set-x').hidden = true; showSettings(); $('s-game').focus(); };
$('s-close').onclick = () => { $('p-set').hidden = true; { const r = NET.open || MP.solo; $(r ? 'p-net' : 'p-main').hidden = false; $(r ? 'n-go' : 's-open').focus(); } };
$('s-reset').onclick = () => { S.trim = 1; changed(); };
// 定規でマウスを10cm動かし、届いたカウント数から DPI のずれや OS の影響を補正する
let meas = null;
$('s-meas').onclick = () => { meas = { x: 0, on: false }; $('s-meas').textContent = '右へ 10 cm 動かして、クリック'; const p = $('s-meas').requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { meas = null; $('s-meas').textContent = '測れませんでした。もう一度押してください'; }); };
document.addEventListener('mousemove', e => { if (meas && document.pointerLockElement) { meas.on = true; meas.x += e.movementX; $('s-trim').textContent = `${Math.abs(Math.round(meas.x))} カウント`; } });
document.addEventListener('mousedown', () => {
  if (!meas?.on) return; const n = Math.abs(meas.x), want = S.dpi * 10 / 2.54; meas = null; document.exitPointerLock();
  const t = want / n; if (t > .2 && t < 5) { S.trim = t; $('s-meas').textContent = '測り直す'; } else $('s-meas').textContent = '動きが小さすぎました。もう一度測る'; changed();
});
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && meas) { meas = null; $('s-meas').textContent = '定規で測って補正する'; showSettings(); } });

// ───────── 友達との対戦 ─────────
// 各自が自分の動きと体力を受け持ち、当たり判定は撃った側で行う。部屋の主が得点と時間の基準になる
// 復活する場所。物陰で、ほかの場所から見えにくい所を選んである。中心をはさんで反対側にも同じものを置く
const SPAWNS = [[6, 0, 27], [17, 0, 29], [17, 0, -29], [6, 0, -29], [28, 0, -4], [28, 0, 4], [16, 0, -1], [0, 0, 17], [10, 0, -9], [10, 0, 9], [29, 3.2, -29], [29, 3.2, 29], [29, 0, -17], [29, 0, 17], [17, 0, 8], [17, 0, -8]].flatMap(([x, y, z]) => [[x, y, z], [-x, y, -z]]);
const spAt = V(), spEye = V(), spDir = V();
// 復活する場所を選ぶ。foes: [{ p, yaw }](生きている敵)、who: 倒された場所と前に復活した場所を覚えておく入れ物
function safeSpawn(foes, who) {
  let best = SPAWNS[0], bd = -1e9;
  for (const q of SPAWNS) {
    let s = rand(5), near = 40; spAt.set(q[0], q[1] + 1.3, q[2]);
    for (const f of foes) {
      const d = Math.hypot(f.p.x - q[0], f.p.y - q[1], f.p.z - q[2]); near = Math.min(near, d); spEye.set(f.p.x, f.p.y + 1.5, f.p.z);
      if (canSee(spEye, spAt)) { s -= 30 - d * .2; if (f.yaw !== undefined) { spDir.subVectors(spAt, spEye); if (Math.abs(Math.atan2(Math.sin(Math.atan2(-spDir.x, -spDir.z) - f.yaw), Math.cos(Math.atan2(-spDir.x, -spDir.z) - f.yaw))) < .8) s -= 12; } } // 敵から見える所、敵が向いている先を避ける
    }
    s += Math.min(near, 26); if (near < 11) s -= 40; if (who.fell && Math.hypot(who.fell.x - q[0], who.fell.z - q[2]) < 14) s -= 12; /* 倒された場所の近く */ if (who.from?.includes(q)) s -= 15; // 同じ場所が続くと、待ち伏せされる
    if (s > bd) { bd = s; best = q; }
  }
  who.from = [best, who.from?.[0]]; return best;
}
function spawnYaw(q) { // 壁ではなく、開けたほうを向いて始める
  let y = 0, b = -1; const c = Math.atan2(q[0], q[2]); spEye.set(q[0], q[1] + 1.5, q[2]); for (let i = 0; i < 16; i++) { const a = c + i * Math.PI / 8, s = Math.min(18, rayBoxes(spEye, spDir.set(-Math.sin(a), 0, -Math.cos(a)), 18)) + Math.cos(a - c) * 5; if (s > b) { b = s; y = a; } } return Math.atan2(Math.sin(y), Math.cos(y));
}
const COLORS = [0xff5a36, 0x3fc8ff, 0xffc52e, 0x7dff5c, 0xd06bff, 0xff6fb5, 0xffffff, 0x35ffd0];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).slice(0, 60);
const cleanName = t => String(t ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) || 'プレイヤー';
const vec = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? V(...a) : null;
const nameOf = id => MP.players.get(id)?.name ?? '?';
let myName = ''; const wcol = (id, i) => SK.glow(id, i, WEAPONS[i].color); try { myName = localStorage.getItem('spacefps.name') || ''; } catch {}
const blinkOn = () => time * 5 % 1 < .55; // 復活直後の無敵の点滅(1秒に5回)
const foeSteel = new THREE.MeshStandardMaterial({ color: 0x4a4f58, metalness: .8, roughness: .35 }), foeBlade = (() => { const h = new THREE.Shape([...EDGE.map(([y, z]) => [z, y]), [-.0165, .705], [.0205, .625], [.026, .13]].map(p => new THREE.Vector2(...p))); return new THREE.ExtrudeGeometry(h, { depth: .009, bevelEnabled: false }).translate(0, 0, -.0045).rotateY(-Math.PI / 2).scale(1.5, 1.5, 1.5); })();
const foeEdges = {}, foeEdge = strip([...EDGE.map(([y, z]) => [[0, y, z], [0, y, z - .05]])]);
const tintSuit = (m, color, glow) => m.traverse(o => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.material = o.material.clone(); o.material.color.set(0xffffff).lerp(new THREE.Color(color), .85).multiplyScalar(.7); o.material.emissive.set(color); o.material.emissiveIntensity = glow; } }); // 白い服を人ごと・チームごとの色に染める。日陰でも見えるよう、わずかに光らせる
function foeSword(sw, id) { // ほかの人が手に持つブレード
  sw.clear(); const x = SK.sil(id), E = x ? x.x.e : EDGE, c = window.FPSItems.by[id]?.c ?? WEAPONS[3].color; if (x) for (const g of x.geo) sw.add(new THREE.Mesh(g, foeSteel)); else sw.add(new THREE.Mesh(foeBlade, foeSteel));
  const s = x ? foeEdges[id] ||= strip(E.map(([y, z]) => [[0, y, z], [0, y, z - .05]]), c) : foeEdge; for (const r of [0, Math.PI / 2]) { const q = new THREE.Mesh(s, addMat({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) })); q.rotation.y = r; q.scale.set(1.5, 1.5, r ? .7 : 1.5); sw.add(q); }
}
function body4(id, color, glow) { const s = SK.eq(id).s, src = SK.model(s), m = enemyMesh('soldier', src); m.userData.skin = src ? s : 's00'; m.userData.want = s; if (src && s !== 's00') { SK.dress(m, color, glow); m.userData.eye.color.set(color).multiplyScalar(2.4); } else tintSuit(m, color, glow); return m; } // スキンを着た体
function redress(e) { // スキンが届いた、変わった。体だけ取り替える
  const m = body4(e.net, e.T.color, mate(e.net) ? .17 : .075); m.position.copy(e.m.position); m.quaternion.copy(e.m.quaternion); m.visible = e.m.visible; m.add(e.arc, e.sw); foeSword(e.sw, SK.eq(e.net).b); e.arc.material.uniforms.col.value.set(wcol(e.net, 3)); scene.remove(e.m); e.m = m; scene.add(m);
}
setInterval(() => { if (MP.on) for (const e of enemies) if (e.net && e.m.userData.skin !== e.m.userData.want && SK.model(e.m.userData.want)) redress(e); }, 400);
function mpAvatar(id) { // 相手の姿
  let e = enemies.find(q => q.net === id); if (e) return e;
  const T = { ...ENEMY.soldier, color: MP.size ? (mate(id) ? 0x3fa8ff : 0xff4a2e) : COLORS[(id - 1) % COLORS.length] }, m = body4(id, T.color, mate(id) ? .17 : .075); m.visible = false; scene.add(m);
  const sw = new THREE.Group(); foeSword(sw, SK.eq(id).b);
  const arc = new THREE.Mesh(foeArc, arcMat(true)); arc.material.uniforms.col.value.set(wcol(id, 3)); arc.position.set(0, .3, .1); arc.visible = false; m.add(arc); sw.position.set(.06, -.02, .42); sw.rotation.order = 'YXZ'; sw.visible = false; m.add(sw); // 手に持つブレード
  e = { type: 'soldier', T, m, sw, arc, shield: { visible: false }, /* 無敵の間 true */ slashAt: -9, net: id, hp: 100, vel: V(), alive: false, buf: [], ph: 0, flash: 0, low: 0 }; enemies.push(e); return e;
}
function mpRemove(id) { const i = enemies.findIndex(e => e.net === id); if (i >= 0) { scene.remove(enemies[i].m); enemies.splice(i, 1); } }
const TEAM_SPAWN = [[0, 0, 28], [24, 3.2, 21], [-24, 3.2, 21]];
function firstSpawn(id) { // 試合の始まりはチームごとに反対側から
  const t = teamOf(id); if (!MP.size || t < 0) return null; const i = [...MP.players].filter(([, p]) => p.t === t).map(([q]) => q).sort((a, b) => a - b).indexOf(id), q = TEAM_SPAWN[i % 3]; return t ? [-q[0], q[1], -q[2]] : q;
}
function mpSpawn(first) {
  const foes = enemies.filter(e => e.alive && !mate(e.net)).map(e => ({ p: e.m.position, yaw: e.buf.length ? e.buf[e.buf.length - 1].y : undefined }));
  if (!first) MP.sp.fell = pl.pos.clone(); else MP.sp = {};
  const team = first && firstSpawn(NET.id), best = team || safeSpawn(foes, MP.sp); pl.pos.set(...best); pl.vel.set(0, 0, 0); pl.yaw = team ? Math.atan2(best[0], best[2]) : spawnYaw(best); pl.pitch = 0; pl.low = false; pl.h = 1.75;
  Object.assign(G, { hp: CFG.hp, deadT: 0, safeT: time + PVP.protect, hurtAt: -99, nades: 1, reload: 0, slideT: 0, streak: 0, strike: 0, ammo: WEAPONS.map(w => w.mag), res: WEAPONS.map(w => w.reserve === Infinity ? Infinity : 3) }); if (first) clearInput(); G.trigger = false; $('dead').hidden = true;
  G.eyeH = 1.6; G.stepUp = 0; G.nextShot = time + .35; placeCamera(0); // 視点もすぐ復活場所へ移す。残っていると、倒れた場所から1発撃ってしまう
}
function mpStart(elapsed, o) { if (o) { PVP.goal = clamp(o.goal | 0, 1, 99) || 20; PVP.minutes = clamp(o.min | 0, 1, 60) || 10; MP.rate = null; MP.alone = false; MP.size = clamp(o.size | 0, 0, 3); }
  // 試合開始(途中参加もここから)
  initAudio(); reset(); G.breakT = 0; MP.on = true; MP.over = false; MP.t0 = performance.now() - elapsed; const z = (elapsed / 1000) % (CFG.lowTime + CFG.zeroTime) >= CFG.lowTime; G.zero = z; G.grav = z ? 0 : CFG.gravLow;
  if (elapsed < 1000) { MP.score = [0, 0]; for (const p of MP.players.values()) p.k = p.d = 0; }
  for (const id of MP.players.keys()) if (id !== NET.id) mpAvatar(id);
  state = 'play'; $('hud').hidden = false; $('board').hidden = true; $('kills').textContent = ''; feedT = bannerT = shake = 0; mpSpawn(elapsed < 1000); mpMenu(false); banner(MP.size ? `${MP.size}v${MP.size}  先に ${PVP.goal} 撃破` : `先に ${PVP.goal} 人倒せば勝ち`); SFX.wave();
}
function mpMenu(open) {
  MP.menu = open; $('menu').hidden = !open;
  if (open) { clearTimeout(relock); clearInput(); if (document.pointerLockElement) document.exitPointerLock(); $('p-main').hidden = $('p-set').hidden = true; $('p-net').hidden = false; mpRoom(); } else { clearInput(); lock(); }
}
function mpDie(by, head) {
  stopReload(); G.hp = 0;  G.deadT = PVP.respawn; G.streak = 0; keys.jump = keys.slide = keys.dash = keys.stay = false; if (S.adsT) mouse.r = false; /* 押したままのキーは残し、復活後すぐ動けるようにする */ mpScore(NET.id, by, head);
  $('dead').hidden = false; $('dead-by').textContent = by && by !== NET.id ? `${nameOf(by)} に倒された` : '力尽きた';
}
function mpScore(dead, by, head) {
  const a = MP.players.get(by), b = MP.players.get(dead); if (b) b.d++; if (a && by !== dead) { a.k++; if (MP.size && a.t >= 0) MP.score[a.t]++; }
  const li = document.createElement('div'); li.textContent = a && by !== dead ? `${a.name} ▶ ${b?.name ?? '?'}${head ? '(ヘッドショット)' : ''}` : `${b?.name ?? '?'} が脱落`; $('kills').prepend(li); while ($('kills').children.length > 5) $('kills').lastChild.remove(); setTimeout(() => li.remove(), 6000);
  if (by === NET.id && by !== dead) { feed('+1', (head ? 'ヘッドショット ' : '') + esc(nameOf(dead))); SFX.kill(); $('hit').style.color = '#ff6a4d'; G.hitT = .2; if (++G.streak % PVP.streak === 0) { G.strike = 1; banner(`${G.streak} 連続撃破  ${keyName(S.bind.KeyF || 'KeyF')} キーで軌道砲`); SFX.wave(); } }
  if (NET.host && a && (MP.size ? Math.max(...MP.score) : a.k) >= PVP.goal) mpFinish();
}
function mpFinish() { if (!NET.host || MP.over) return; mpSync(); NET.send('end', 0); mpEnd(); }
function mpEnd() {
  if (MP.over) return; MP.over = true; clearInput(); $('dead').hidden = true; $('board').hidden = false; mpBoard(); const top = mpRank()[0]; { const t = teamOf(NET.id), [x, y] = MP.score; banner(MP.alone ? '相手が抜けたため勝利' : MP.size ? (x === y ? '引き分け' : (x > y ? 0 : 1) === t ? '勝利' : '敗北') : top?.[0] === NET.id ? '勝利' : `${top?.[1].name ?? ''} の勝ち`); } SFX.wave();
  setTimeout(() => { if (MP.on && MP.over) { $('board').hidden = true; mpMenu(true); } }, 6000);
}
function mpQuit(msg, keep) { // 部屋を出る
  MP.match = null; NET.leave(); MP.bots = []; MP.on = MP.menu = MP.over = MP.solo = MP.busy = false; for (const t of tags) t.hidden = true; MP.players.clear(); reset(); state = 'menu'; $('hud').hidden = $('board').hidden = $('dead').hidden = $('wait').hidden = true; if (document.pointerLockElement && !keep) document.exitPointerLock();
  $('menu').hidden = false; $('p-main').hidden = $('p-set').hidden = true; $('p-net').hidden = false; mpRoom(); $('n-msg').textContent = msg || '';
}
const mpRank = () => [...MP.players].sort((a, b) => b[1].k - a[1].k || a[1].d - b[1].d);
const mpLeft = () => Math.max(0, PVP.minutes * 60 - (performance.now() - MP.t0) / 1000);
const mpClock = () => { const t = Math.ceil(mpLeft()); return `残り ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const mpTop = () => { if (MP.size) { const m = Math.max(0, teamOf(NET.id)); return `味方 ${MP.score[m]} - ${MP.score[1 - m]} 敵`; } const t = mpRank()[0]; return t ? `首位 ${t[1].name} ${t[1].k}` : ''; };
function mpBoard() {
  const rows = l => l.map(([id, p]) => `<tr class="${id === NET.id ? 'me' : ''}"><td>${esc(p.name)}</td><td>${p.k}</td><td>${p.d}</td></tr>`).join(''), m = Math.max(0, teamOf(NET.id)), th = '<th>撃破</th><th>死亡</th></tr>';
  $('board').innerHTML = `<table>${MP.size ? [m, 1 - m].map((t, i) => `<tr class="t${i}"><th>${i ? '敵' : '味方'} <b>${MP.score[t]}</b></th>${th}${rows(mpRank().filter(x => x[1].t === t))}`).join('') : `<tr><th>プレイヤー</th>${th}${rows(mpRank())}`}</table>`;
}
function mpSync(to = 0) { NET.send('sync', { on: MP.on && !MP.over, el: performance.now() - MP.t0, size: MP.size, goal: PVP.goal, min: PVP.minutes, sc: MP.score, p: [...MP.players].map(([id, p]) => [id, p.name, p.k, p.d, p.t ?? -1]) }, to); }
let sendT = 0, syncT = 0, tagUsed = 0, lastP = [], lastSent = -9; const tags = [], tagV = V();
function nameTag(e) { // 味方の名前は壁ごしでも見える
  const t = tags[tagUsed] ??= $('tags').appendChild(document.createElement('span')); tagUsed++; tagV.copy(e.m.position); tagV.y += 1.15; camera.updateMatrixWorld(); tagV.project(camera); const ok = tagV.z < 1 && Math.abs(tagV.x) < 1.05 && Math.abs(tagV.y) < 1.05; t.hidden = !ok; if (!ok) return;
  const n = nameOf(e.net); if (t.textContent !== n) t.textContent = n; t.style.transform = `translate(${((tagV.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - tagV.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
}
function mpUpdate(dt) {
  if (G.deadT > 0) { G.deadT -= dt; $('dead-t').textContent = Math.max(1, Math.ceil(G.deadT)); if (G.deadT <= 0 && !MP.over) mpSpawn(); }
  if ((sendT -= dt) <= 0) { sendT = 1 / 20; const p = [...arr(pl.pos), +pl.yaw.toFixed(3), +pl.pitch.toFixed(3), (G.ground ? 1 : 0) | (pl.low ? 2 : 0) | (G.deadT > 0 ? 0 : 4) | (blade() ? 8 : 0)]; // 動いていない間と、倒れている間は、送る回数を減らして無料枠を長く使う
    if (NET.host && MP.bots.length || p.some((v, i) => v !== lastP[i]) && !(G.deadT > 0 && !(lastP[5] & 4)) || time - lastSent > .25) { lastP = p; lastSent = time; NET.send('p', p, 0, true); } }
  if (NET.host && !MP.over) { if ((syncT -= dt) <= 0) { syncT = 2; mpSync(); } if (mpLeft() <= 0) mpFinish(); }
  if (NET.host && !MP.over) for (const b of MP.bots) { botUpdate(b, dt); if (MP.over) break; }
  const now = performance.now() - 130; let aim = '', aimMate = false; tagUsed = 0; // 0.13秒前の位置を、前後の記録からなめらかに求める
  camera.getWorldDirection(v1); let near_ = rayBoxes(camera.position, v1, 90);
  for (const e of enemies) {
    if (!e.net) continue; const b = e.buf; while (b.length > 2 && b[1].t <= now) b.shift(); e.m.visible = e.alive && b.length > 0; if (!e.m.visible) { e.m.position.y = -500; e.m.updateMatrixWorld(); continue; } // 倒れている間は当たらない場所へ
    const p = b[0], q = b[1] || p, k = q === p ? 0 : clamp((now - p.t) / Math.max(1, q.t - p.t), 0, 1.3), pos = v2.lerpVectors(p.p, q.p, k); let dy = q.y - p.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const old = e.m.position, x = old.x, z = old.z; e.low += ((q.f & 2 ? 1 : 0) - e.low) * (1 - Math.exp(-14 * dt)); old.set(pos.x, pos.y + 1.1 - e.low * .45, pos.z); e.m.rotation.set(0, p.y + dy * k + Math.PI, 0); const sp = Math.min(14, Math.hypot(old.x - x, old.z - z) / Math.max(dt, .001));
    e.sp = (e.sp || 0) + (sp - (e.sp || 0)) * (1 - Math.exp(-10 * dt)); e.ph += e.sp * dt * 1.5; const [a, c, sa, sc] = e.m.userData.legs, amp = Math.min(.8, e.sp * .11) * (1 - e.low), w = e.ph * 1.4, L = e.low;
    if (q.f & 1) { a.rotation.x = Math.sin(w) * amp - amp * .15 - L * 1.3; c.rotation.x = -Math.sin(w) * amp - amp * .15 - L * .5; sa.rotation.x = Math.max(0, Math.cos(w)) * amp * 1.5 + .08 + L * 1.5; sc.rotation.x = Math.max(0, -Math.cos(w)) * amp * 1.5 + .08 + L * 1.7; } else { a.rotation.x = -.55; c.rotation.x = -.1; sa.rotation.x = .9; sc.rotation.x = .6; }
    { const on = !(e.shield.visible = !!(b[b.length - 1].f & 16)) || blinkOn(); for (const c of e.m.children) c.visible = on; e.arc.visible = false; }
    if (e.sw.visible = !!(q.f & 8) && (!e.shield.visible || blinkOn())) { const s = clamp((time - e.slashAt) / .24, 0, 1), on = s < 1 ? 1 : 0; e.sw.rotation.set(on ? 1.4 : .7, on ? 1.2 - s * 2.4 : 0, 0); if (on) { e.arc.visible = true; e.arc.scale.x = -1; e.arc.rotation.set(0, 0, .3); e.arc.material.uniforms.a.value = (1 - s) ** 1.3 * .9; } }
    e.flash = Math.max(0, e.flash - dt * 7); e.m.userData.eye.color.set(e.T.color).multiplyScalar(2.4 + e.flash * 5); e.m.updateMatrixWorld();
    if (e.alive) { const h = enemyHit(camera.position, v1, e).t; if (h < near_) { near_ = h; aim = nameOf(e.net); aimMate = mate(e.net); } if (mate(e.net)) nameTag(e); }
  }
  $('aim').textContent = aimMate ? '' : aim; for (let i = tagUsed; i < tags.length; i++) tags[i].hidden = true;
}
let roomLock = false; // 新しい入室を止めているか
function mpRoom() { // 部屋の画面
  const M = MP.match, inR = NET.open || MP.solo, find = !inR && FIND.mode >= 0, play = MP.on && !MP.over, md = +$('d-mode').value, tm = inR ? MP.size : md; $('n-in').hidden = $('n-back').hidden = inR; $('n-room').hidden = !inR; $('n-opts').hidden = $('d-modes').hidden = inR && (!NET.host || play); $('n-share').hidden = MP.solo || !!M; $('n-leave').textContent = MP.solo ? 'やめる' : '部屋を出る';
  for (const b of document.querySelectorAll('#d-modes button')) b.setAttribute('aria-pressed', +b.value === md); $('d-brow').hidden = md > 0; $('d-info').textContent = md ? `${md}人対${md}人のチーム戦です。チームの合計撃破数で競います。${md > 1 ? '空いた枠にはCPUが入り、味方の弾は当たりません。' : '「相手を探す」はレート戦で、CPUは入りません。'}` : 'FFA(個人戦)です。自分以外は全員が敵で、先に決めた人数を倒した人が勝ちます。最大8人まで遊べます。'; $('d-info').hidden = $('d-modes').hidden;
  $('n-find').hidden = !find; if (find) { for (const k of ['n-in', 'n-back', 'n-opts', 'd-modes', 'd-info']) $(k).hidden = true; drawFind(); return; } if (M) $('n-opts').hidden = $('d-modes').hidden = $('d-info').hidden = true;
  for (const b of document.querySelectorAll('#d-modes button')) { const i = +b.value, c = FIND.n, t = c ? `待ち ${c.w[i]}人・対戦中 ${c.p[i]}人` : ''; b.innerHTML = `${MNAME[i]}<small>${inR ? '' : t}</small>`; }
  if (!inR) $('q-info').innerHTML = `オンラインの相手と遊ぶ${md < 2 && FIND.me ? ` <b>レート ${FIND.me.r[md] | 0}</b>(${FIND.me.g[md] | 0}戦)` : md < 2 ? '(レート戦)' : '(1人で入れます)'}`;
  if (!inR) return;
  const li = ([id, p]) => `<li>${esc(p.name)}${id === NET.boss && !MP.solo && !M ? '(部屋の主)' : ''}${id === NET.id ? '(自分)' : ''}${NET.host && !MP.solo && !M && id !== NET.id && id < 100 ? ` <button class="kick" data-id="${id}" title="この人を部屋から外す">外す</button>` : ''}</li>`, all = [...MP.players], wait = all.filter(x => !(x[1].t >= 0));
  $('n-code').textContent = NET.code; $('n-list').innerHTML = tm ? [0, 1].map(t => `<div class="tm t${t}"><h3>${t ? '赤' : '青'}チーム</h3><ul>${all.filter(x => x[1].t === t).map(li).join('')}${play ? '' : '<li class="cpu">CPU</li>'.repeat(Math.max(0, tm - all.filter(x => x[1].t === t).length))}</ul></div>`).join('') + (wait.length ? `<div class="tm"><h3>次の試合から</h3><ul>${wait.map(li).join('')}</ul></div>` : '') : `<ul>${all.map(li).join('')}</ul>`;
  for (const b of document.querySelectorAll('#n-list .kick')) b.onclick = () => { if (b.dataset.sure) { NET.send('kick', +b.dataset.id); roomLock = true; mpRoom(); } else { b.dataset.sure = 1; b.textContent = '本当に外す'; } };
  $('n-lock').hidden = !NET.host || MP.solo || !!M; $('n-lock').textContent = roomLock ? '入室を再開する' : '新しい入室を止める';
  const lone = !MP.solo && humans() < 2; $('n-swap').hidden = !tm || play || MP.solo || !!M || !(teamOf(NET.id) >= 0);
  $('n-go').hidden = !play && !NET.host; $('n-go').textContent = play ? '試合に戻る' : MP.over ? 'もう一度対戦する' : '対戦を始める'; $('n-go').disabled = !play && !tm && MP.players.size < 2 && !+$('d-bots').value;
  $('n-wait').textContent = play || MP.solo ? '' : NET.host ? (lone ? '番号を友達に伝えて、入ってくるのを待ってください。CPUだけを相手に始めることもできます。' : 'そろったら始めてください。途中からでも入れます。') : MP.busy ? '試合中です。満員なので、終わったら次の試合から入ります。' : '部屋の主が始めるのを待っています。';
  if (M) { // 相手さがしで入った部屋
    const r = MP.rate; $('n-go').hidden = !MP.on; $('n-go').disabled = false; $('n-go').textContent = play ? '試合に戻る' : '次の相手を探す'; $('n-leave').textContent = '抜ける';
    $('n-wait').innerHTML = MP.over ? (r ? `<span id="n-rate">レート ${r.from | 0} → <b>${r.to | 0}</b>(${r.to >= r.from ? '+' : ''}${r.to - r.from})</span>` : '') : play ? (M.rated ? 'レート戦です。途中で抜けると最下位の扱いになり、レートが下がります。' : '') : `${MNAME[M.mode]}  ${humans()} / ${M.n}人がつながりました。まもなく始まります。`;
  }
}
// CPU の対戦相手。部屋の主のところで動き、ほかの人からは普通のプレイヤーと同じに見える
const BOT_LV = [{ acc: .13, react: .75, turn: 4, speed: 5.8 }, { acc: .23, react: .42, turn: 7, speed: 7.2 }, { acc: .38, react: .22, turn: 11, speed: 8.6 }];
const BOT_NAMES = ['ノヴァ', 'オリオン', 'ベガ', 'リゲル', 'アトラス', 'シリウス', 'カイパー'];
const botEye = (b, o) => o.set(b.p.x, b.p.y + 1.55, b.p.z), bt1 = V(), bt2 = V(), bt3 = V();
function botFoes(b, all) { // 撃てる相手: 自分、ほかの人、ほかの CPU。復活直後の無敵の人は、狙わず追いかけない(all なら入れる)
  const l = []; if (!(G.deadT > 0) && (all || time >= G.safeT) && !mates(b.id, NET.id)) l.push({ id: NET.id, p: pl.pos, v: pl.vel, yaw: pl.yaw });
  for (const e of enemies) if (e.net && e.net < 100 && e.alive && e.buf.length && (all || !(e.buf[e.buf.length - 1].f & 16)) && !mates(b.id, e.net)) l.push({ id: e.net, p: e.buf[e.buf.length - 1].p, v: e.vel, yaw: e.buf[e.buf.length - 1].y });
  for (const q of MP.bots) if (q !== b && q.hp > 0 && (all || time >= q.safeT) && !mates(b.id, q.id)) l.push(q); return l;
}
function botSpawn(b) {
  const team = b.first && firstSpawn(b.id); b.fellAt = b.p.clone(); b.sp ||= {}; b.sp.fell = b.first ? null : b.fellAt; const best = team || safeSpawn(botFoes(b, true), b.sp);
  b.last = null;
  b.first = false; b.p.set(...best); b.v.set(0, 0, 0); Object.assign(b, { yaw: team ? Math.atan2(best[0], best[2]) : spawnYaw(best), pitch: 0, hp: CFG.hp, deadT: 0, safeT: time + PVP.protect, hurtAt: -99, tgt: 0, look: 0, seen: 0, goal: null, mag: 30, next: 0, burst: 0, sendT: 0, side: 1, ground: true });
}
function botHurt(b, d, by, head, w = -1) {
  if (b.hp <= 0 || MP.over || time < b.safeT || mates(b.id, by)) return; b.hp -= d; b.hurtAt = time; if (by && by !== b.id && !b.seen) { b.tgt = by; b.look = 0; }
  if (b.hp <= 0) { b.hp = 0; b.deadT = PVP.respawn; NET.as(b.id, 'die', { by, h: !!head, w, p: arr(b.p), v: arr(b.v) }); }
}
NET.onbot = m => { const b = MP.bots.find(q => q.id === m.t); if (b && m.k === 'hit' && NET.open) { if (b.hp > 0) { b.hp = m.d.hp; b.hurtAt = time; if (m.f && !b.seen) { b.tgt = m.f; b.look = 0; } } return; } if (b && m.k === 'hit' && Number.isFinite(m.d?.d) && m.d.d > 0) botHurt(b, m.d.d, m.f, m.d.h, m.d.w); };
function botUpdate(b, dt) {
  const L = b.L; if ((b.sendT = (b.sendT || 0) - dt) <= 0) { b.sendT = 1 / 20; NET.as(b.id, 'p', [...arr(b.p), +(b.yaw || 0).toFixed(3), +(b.pitch || 0).toFixed(3), (b.ground ? 1 : 0) | (b.hp > 0 ? 4 : 0) | (time < b.safeT ? 16 : 0)], 0, true); }
  if (b.hp <= 0) { if ((b.deadT -= dt) <= 0) botSpawn(b); return; }
  if (time - b.hurtAt > CFG.regenDelay) b.hp = Math.min(CFG.hp, b.hp + CFG.regen * dt);
  // 相手を決める
  const foes = botFoes(b), eye = botEye(b, bt1); let t = foes.find(f => f.id === b.tgt);
  if ((b.look -= dt) <= 0) {
    b.look = rand(.15, .35); let best = null, bd = 75; for (const f of foes) { const d = f.p.distanceTo(b.p) * (f.id === b.tgt ? .7 : 1); if (d < bd && canSee(eye, bt2.set(f.p.x, f.p.y + 1.1, f.p.z))) { bd = d; best = f; } }
    if (best) { if (best.id !== b.tgt || !b.see) b.seen = 0; b.tgt = best.id; t = best; } b.see = !!best; if (best) b.last = best.p.clone();
  }
  if (!t) { b.see = false; b.tgt = 0; } b.seen = b.see ? b.seen + dt : 0;
  // 動く: 見えていれば横に動きながら間合いを取り、見えなければ最後に見た場所や各所を回る
  if (!b.goal || (b.goalT -= dt) < 0) {
    if (b.see && t) { b.side = rand() < .5 ? -1 : 1; const a = Math.atan2(b.p.x - t.p.x, b.p.z - t.p.z) + b.side * rand(.35, 1), d = rand(8, 18); b.goal = V(t.p.x + Math.sin(a) * d, t.p.y + rand(-1, 3), t.p.z + Math.cos(a) * d); b.goalT = rand(.7, 1.6); }
    else { const q = b.last || (foes.length && rand() < .6 ? foes[Math.floor(rand(foes.length))].p : null) || V(rand(-28, 28), 0, rand(-28, 28)); b.goal = V(q.x + rand(-4, 4), q.y + rand(0, 3), q.z + rand(-4, 4)); b.last = null; b.goalT = rand(2.5, 5); }
    b.goal.x = clamp(b.goal.x, -29, 29); b.goal.z = clamp(b.goal.z, -29, 29); b.goal.y = clamp(b.goal.y, 0, 9);
  }
  const gx = b.goal.x - b.p.x, gz = b.goal.z - b.p.z, gl = Math.hypot(gx, gz), go = gl > .8 ? L.speed / gl : 0; if (gl < 1.2) b.goalT = Math.min(b.goalT, .15);
  if (G.zero) { b.v.lerp(bt2.set(gx * go, clamp(b.goal.y - b.p.y, -4, 4), gz * go), 1 - Math.exp(-1.6 * dt)); if (moveBody(b.p, b.v, .32, 1.75, dt).blocked) b.goal.y = Math.min(9, b.p.y + 4); b.ground = false; }
  else {
    const k = 1 - Math.exp(-(b.ground ? 10 : 2) * dt); b.v.x += (gx * go - b.v.x) * k; b.v.z += (gz * go - b.v.z) * k; b.v.y -= G.grav * dt; const r = moveBody(b.p, b.v, .32, 1.75, dt); b.ground = r.ground;
    if (r.ground && (r.blocked || rand() < dt * (b.see ? .35 : .12))) { b.v.y = r.blocked ? 8.4 : 5.5; b.ground = false; } if (r.blocked && !r.ground && b.v.y < 1 && b.p.y > .3 && !b.air) { b.v.y = 6.5; b.air = true; } if (r.ground) b.air = false; // 2段目のジャンプ
  }
  if (!G.zero) { const o = Math.max(Math.abs(b.p.x), Math.abs(b.p.z)); if (o > 32.3) { if (b.ground && o < 41) { b.v.y = 8.4; b.ground = false; } else if (!b.ground && b.p.y < 1.5 && !b.air) { b.v.y = 9; b.air = true; } } } // 浮いた足場から主甲板へ跳んで戻る
  for (const w of wells) { const d = bt2.subVectors(w.m.position, b.p), l = d.length(); if (l < 8 && w.t > 0) b.v.addScaledVector(d.divideScalar(l || 1), (1 - l / 9) * 40 * dt); }
  if (b.p.y < -28) { b.safeT = 0; if (!NET.open) botHurt(b, 999, 0, false); else if (time - (b.fell ?? -9) > .5) { b.fell = time; NET.as(b.id, 'self', { d: 999 }, b.id); } return; }
  // 狙う・撃つ
  const at = b.see && t ? bt2.set(t.p.x, t.p.y + 1.1, t.p.z) : bt2.set(b.goal.x, b.p.y + 1.55, b.goal.z); botEye(b, eye); const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z, dist = Math.hypot(dx, dy, dz);
  let da = Math.atan2(-dx, -dz) - b.yaw; da = Math.atan2(Math.sin(da), Math.cos(da)); if (dist > .6) b.yaw += clamp(da, -L.turn * dt, L.turn * dt); b.pitch = Math.atan2(dy, Math.hypot(dx, dz) || 1);
  if (b.mag <= 0) { b.mag = 30; b.next = time + WEAPONS[0].reload; b.burst = 0; NET.as(b.id, 'act', 1); }
  if (!(b.see && t) || b.seen < L.react || Math.abs(da) > .12 || time < b.next) return;
  if (b.burst <= 0) { b.burst = Math.ceil(rand(4, 11)); b.next = time + rand(.12, .45); return; }
  if (!canSee(eye, at)) { b.look = 0; return; }
  b.burst--; b.mag--; b.next = time + WEAPONS[0].rate * 1.15; b.safeT = 0; const sp = Math.hypot(t.v.x, t.v.z), hit = rand() < L.acc * clamp(1.2 - dist / 55, .2, 1) * (sp > 9 ? .7 : 1), head = hit && rand() < .1;
  const dir = bt3.set(dx, dy + (head ? .5 : 0), dz).normalize(); if (!hit) { dir.x += rand(-.05, .05) + .02 * b.side; dir.y += rand(-.03, .05); dir.z += rand(-.05, .05); dir.normalize(); }
  NET.as(b.id, 'shot', { w: 0, e: [arr(eye.clone().addScaledVector(dir, hit ? dist : rayBoxes(eye, dir, 120)))] });
  if (hit) { const d = Math.round(WEAPONS[0].dmg * PVP.scale[0] * (head ? 2 : 1)), q = MP.bots.find(o => o.id === t.id); if (q && !NET.open) botHurt(q, d, b.id, head); else NET.as(b.id, 'hit', { d, h: head, w: 0 }, t.id); }
}
Object.assign(NET.handlers, {
  look(d, f) { const I = window.FPSItems, o = {}; for (const s in I.SLOTS) o[s] = I.by[d?.[s]]?.slot === s ? d[s] : s + '00'; SK.looks.set(f, o); SK.model(o.s); const e = enemies.find(q => q.net === f); if (e) redress(e); },
  hello(d, f) {
    if (!NET.host) return; const live = MP.on && !MP.over, was = live && MP.players.get(f), p = was || { name: cleanName(d?.name), k: 0, d: 0, t: -1 }; MP.players.set(f, p);
    if (live && MP.size && !(p.t >= 0)) { const b = MP.bots.pop(); if (b) { p.t = teamOf(b.id); MP.players.delete(b.id); mpRemove(b.id); } } if (!live) setTeams(); // 試合中なら CPU と交代、満員なら次の試合から
    if (MP.on) mpAvatar(f); mpSync(); if (live && (!MP.size || p.t >= 0)) NET.send('start', { el: performance.now() - MP.t0, goal: PVP.goal, min: PVP.minutes, size: MP.size }, f); mpRoom();
  },
  team(d, f) { if (NET.host && !(MP.on && !MP.over)) swapTeam(f); },
  sync(d, f) {
    if (f !== NET.boss || !Array.isArray(d?.p)) return; const ids = new Set(); MP.size = clamp(d.size | 0, 0, 3); MP.busy = !!d.on; if (Array.isArray(d.sc)) MP.score = [d.sc[0] | 0, d.sc[1] | 0]; for (const [id, n, k, x, t] of d.p) MP.players.set(id, { name: cleanName(n), k: k | 0, d: x | 0, t: t | 0 }); for (const [id] of d.p) { ids.add(id); if (MP.on && id !== NET.id) mpAvatar(id); }
    for (const id of [...MP.players.keys()]) if (!ids.has(id)) { MP.players.delete(id); mpRemove(id); } if (d.on && MP.on) { const t = performance.now() - d.el; if (Math.abs(t - MP.t0) > 250) MP.t0 = t; } if (!$('p-net').hidden) mpRoom();
  },
  start(d, f) { if (f === NET.boss && Number.isFinite(d?.el)) mpStart(d.el, d); },
  end(d, f) { if (f === NET.boss && MP.on) mpEnd(); },
  p(d, f) { if (!MP.on || !Array.isArray(d) || d.length !== 6 || !d.every(Number.isFinite) || !MP.players.has(f)) return; const e = mpAvatar(f), t = performance.now(), n = { t, p: V(d[0], d[1], d[2]), y: d[3], f: d[5] }, l = e.buf[e.buf.length - 1], al = !!(d[5] & 4); if (al !== e.alive || (l && l.p.distanceTo(n.p) > 9)) e.buf.length = 0; else if (l && t - l.t > 110) e.buf.push({ ...l, t: t - 50 }); /* 止まっていた人が動き出したとき、間のびさせない */ e.alive = al; e.buf.push(n); if (e.buf.length > 20) e.buf.shift(); },
  shot(d, f) { const e = enemies.find(q => q.net === f), w = WEAPONS[d?.w]; if (!e || !w || !Array.isArray(d.e)) return; const a = e.m.localToWorld(V(.04, .05, .8)); for (const q of d.e.slice(0, 12)) { const b = vec(q); if (b) { beam(a, b, wcol(f, d.w)); burst(b, wcol(f, d.w), 2, 4, .08, .3); } } flash(a, wcol(f, d.w), 14); SFX.foeShot(d.w, a, mate(f)); },
  act(d, f) { const e = enemies.find(q => q.net === f); if (!MP.on || !e?.alive) return; if (d === 1) SFX.foeReload(e.m.position, mate(f) ? .2 : .55); if (d === 2) { e.slashAt = time; SFX.foeSlash(e.m.position, mate(f)); } },
  hit(d, f) { if (MP.on && !mate(f) && Number.isFinite(d?.d) && d.d > 0) hurt(d.d, enemies.find(e => e.net === f)?.m.position.clone(), f, !!d.h, NET.open ? d.hp : undefined); },
  caught(d) { if (!MP.players.has(d)) return; const li = document.createElement('div'); li.textContent = `${nameOf(d)} を不正の疑いで外しました`; $('kills').prepend(li); setTimeout(() => li.remove(), 9000); },
  fix(d) { const p = vec(d); if (p && MP.on && !(G.deadT > 0)) { pl.pos.copy(p); pl.vel.multiplyScalar(.3); } }, // サーバーが認めた場所へ戻る
  die(d, f) { if (!MP.on) return; if (f === NET.id) { if (!(G.deadT > 0) && !MP.over) mpDie(d?.by | 0, !!d?.h); return; } const bot = NET.host && NET.open && MP.bots.find(b => b.id === f); if (bot) { bot.hp = 0; bot.deadT = PVP.respawn; } const e = enemies.find(q => q.net === f), v = vec(d?.v); if (e) { e.alive = false; e.buf.length = 0; const c = body4(f, e.T.color, .05); c.position.copy(e.m.position); c.quaternion.copy(e.m.quaternion); c.userData.eye.color.set(0x181818); scene.add(c); corpses.push({ m: c, v: (v || V()).setY((v?.y || 0) + 2.5), spin: V().randomDirection().multiplyScalar(4), t: 3.5 }); burst(e.m.position, e.T.color, 16, 6, .13, .7); { const x = d?.by === NET.id && SK.fxOf(NET.id, d?.w ?? -1); /* 演出は倒した本人の画面だけに出す */ if (x) fxKill(x, corpses[corpses.length - 1]); } e.m.visible = false; SFX.down(e.m.position); } mpScore(f, d?.by | 0, !!d?.h); },
  rocket(d, f) { const p = vec(d?.p), v = vec(d?.v); if (!p || !v || !MP.on) return; const m = new THREE.Mesh(GEO.rocket, new THREE.MeshBasicMaterial({ color: new THREE.Color(wcol(f, 2)).multiplyScalar(2.4) })); m.position.copy(p); scene.add(m); rockets.push({ m, v, t: 4, dmg: 0, ghost: f }); SFX.foeShot(2, p, mate(f)); },
  boom(d, f) { const p = vec(d?.p); if (!p || !MP.on) return; const i = rockets.findIndex(r => r.ghost === f); if (i >= 0) { scene.remove(rockets[i].m); rockets.splice(i, 1); } explode(p, 0x8dff7a, 1.9); },
  nade(d) { const p = vec(d?.p), v = vec(d?.v); if (!p || !v || !MP.on) return; const m = new THREE.Mesh(GEO.nade, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, .6, 2.8) })); m.position.copy(p); scene.add(m); grens.push({ m, v, t: 1.1, ghost: true }); },
  well(d) { const p = vec(d?.p); if (p && MP.on) addWell(p, true); }, strike(d) { const p = vec(d?.p); if (p && MP.on) { addStrike(p, true); banner('軌道砲が来る'); } },
});
// 部屋の主が替わった。自分が選ばれたら、CPU を今いる場所から引き継ぐ
NET.onboss = (id, lock) => {
  MP.bots = []; roomLock = lock; if (!NET.host) { if (!MP.on) NET.send('hello', { name: myName }, id); mpRoom(); return; }
  if (MP.on && !MP.over) for (const [q] of MP.players) if (q >= 100) {
    const e = mpAvatar(q), l = e.buf[e.buf.length - 1], up = !!(e.alive && l), b = { id: q, L: BOT_LV[MP.match ? 1 : $('d-level').value] || BOT_LV[1], p: up ? l.p.clone() : V(), v: V(), yaw: up ? l.y : 0, pitch: 0, hp: up ? CFG.hp : 0, deadT: up ? 0 : PVP.respawn, safeT: up && l.f & 16 ? time + 1 : 0, hurtAt: -99, tgt: 0, look: 0, seen: 0, goal: null, mag: 30, next: time + .5, burst: 0, sendT: 0, side: 1, ground: up && !!(l.f & 1) }; MP.bots.push(b);
  }
  if (!(MP.on && !MP.over)) setTeams(); syncT = 0; mpSync(); mpRoom();
};
document.addEventListener('visibilitychange', () => { if (NET.open) NET.send('away', document.hidden ? 1 : 0); if (!document.hidden) document.title = TITLE; }); // 裏に回すと画面が止まるので、CPU の操作をほかの人に任せる
const TITLE = document.title;
NET.onleave = id => {
  const t = teamOf(id), rated = MP.match?.rated; if (rated && MP.on && !MP.over && humans() <= 2) MP.alone = true; MP.players.delete(id); mpRemove(id); if (NET.host && !(MP.on && !MP.over)) setTeams();
  if (NET.host && MP.on && !MP.over && MP.size && t >= 0 && !rated) { addBot(t); mpAvatar(MP.bots[MP.bots.length - 1].id); }
  if (MP.on && !MP.over) mpBoard(); mpRoom(); if (NET.host) mpSync();
  if (rated && !MP.on && humans() < 2) NET.onclose(''); }; // 始まる前に相手がいなくなったら、すぐ探し直す
NET.onclose = msg => { const m = MP.match && { ...MP.match }, again = m && !MP.over && (!m.rated || !MP.on); mpQuit(m && !again ? MP.over ? '' : msg : msg); if (again) { findMatch(m.mode); $('n-msg').textContent = '相手との接続が切れたため、もう一度探しています。'; } };
async function mpConnect(fn, label) {
  myName = cleanName($('n-name').value); $('n-name').value = myName; try { localStorage.setItem('spacefps.name', myName); } catch {}
  $('n-msg').textContent = label; $('n-make').disabled = $('n-join').disabled = true;
  try { await fn(); SK.looks.clear(); NET.look(); MP.match = NET.info && { ...NET.info, at: performance.now() }; MP.solo = false; MP.bots = []; MP.players.clear(); MP.players.set(NET.id, { name: myName, k: 0, d: 0 }); if (!NET.host) NET.send('hello', { name: myName }, 1); else { MP.size = MP.match ? MP.match.size : +$('d-mode').value; setTeams(); } if (document.hidden) NET.send('away', 1); $('n-msg').textContent = ''; } catch (e) { console.warn(e); if (document.pointerLockElement) document.exitPointerLock(); $('n-msg').textContent = e.message; $('p-net').hidden || NET.lobby.open(); }
  $('n-make').disabled = $('n-join').disabled = false; mpRoom();
}
$('n-open').onclick = () => { NET.lobby.open(); NET.auth.load(); $('d-bots').value = DM.bots; $('p-main').hidden = true; $('p-net').hidden = false; $('n-name').value = myName; mpRoom(); $('n-name').focus(); };
$('n-back').onclick = () => { NET.lobby.close(); NET.leave(); $('p-net').hidden = true; $('p-main').hidden = false; $('n-open').focus(); };
$('n-make').onclick = () => { $('d-bots').value = '0'; roomLock = false; mpConnect(() => NET.create(), '部屋を作っています…'); };
$('n-join').onclick = () => { const c = $('n-num').value.trim(); if (c.length < 6) { $('n-msg').textContent = '6文字の部屋番号を入れてください。'; return; } mpConnect(() => NET.join(c), '部屋につないでいます…'); };
$('n-num').onkeydown = e => { if (e.key === 'Enter') $('n-join').click(); };
$('n-copy').onclick = async () => { try { await navigator.clipboard.writeText(NET.code); $('n-copy').textContent = 'コピーしました'; } catch { $('n-copy').textContent = 'コピーできませんでした'; } setTimeout(() => { $('n-copy').textContent = '番号をコピー'; }, 1500); };
const humans = () => [...MP.players.keys()].filter(i => i < 100).length, DM = { bots: '5', level: '1', goal: '20', min: '10', mode: '0' };
try { Object.assign(DM, JSON.parse(localStorage.getItem('spacefps.dm') || '{}')); } catch {}
for (const k in DM) { const e = $('d-' + k); e.value = DM[k]; if (!e.value) e.selectedIndex = 0; e.onchange = () => { DM[k] = e.value; try { localStorage.setItem('spacefps.dm', JSON.stringify(DM)); } catch {} if (k === 'mode' && !(MP.on && !MP.over)) { MP.size = +e.value; if (NET.host) { setTeams(); mpSync(); } } mpRoom(); }; }
function setTeams() { // 人をチームに割り振る。入りきらない人は次の試合まで待つ
  const n = MP.size, c = [0, 0]; if (NET.host) MP.players = new Map([...MP.players].sort((a, b) => a[0] - b[0])); for (const id of [...MP.players.keys()]) if (id >= 100) MP.players.delete(id); MP.bots = [];
  for (const p of MP.players.values()) { if (!n || !(p.t >= 0) || c[p.t] >= n) p.t = -1; else c[p.t]++; }
  if (n) for (const p of MP.players.values()) if (p.t < 0) { const t = c[0] <= c[1] ? 0 : 1; if (c[t] < n) { p.t = t; c[t]++; } }
}
function swapTeam(id) {
  const p = MP.players.get(id); if (!p || !MP.size || p.t < 0) return; const to = 1 - p.t, l = [...MP.players].filter(([i, q]) => i < 100 && q.t === to);
  if (l.length >= MP.size) l[0][1].t = p.t; p.t = to; mpSync(); mpRoom(); // 満員なら1人と入れ替わる
}
function addBot(t) {
  const used = new Set(MP.bots.map(b => b.id)); let i = 0; while (used.has(112 - i)) i++;
  MP.bots.push({ id: 112 - i, L: BOT_LV[MP.match ? 1 : $('d-level').value] || BOT_LV[1], p: V(), v: V(), yaw: 0, hp: 0, deadT: .01 }); MP.players.set(112 - i, { name: BOT_NAMES[i % 7] + ' CPU', k: 0, d: 0, t });
}
function dmStart() { // 部屋の主が試合を始める
  const M = MP.match; MP.size = M ? M.size : +$('d-mode').value; setTeams(); const o = { el: 0, goal: M ? M.goal : +$('d-goal').value, min: M ? M.mins : +$('d-min').value, size: MP.size };
  if (M?.rated) { if (humans() < 2) return; } // レート戦に CPU は入れない
  else if (MP.size) for (const t of [0, 1]) { let c = [...MP.players.values()].filter(p => p.t === t).length; while (c++ < MP.size) addBot(t); }
  else { const n = Math.min(Math.max(+$('d-bots').value, MP.solo ? 1 : 0), 8 - humans()); if (humans() + n < 2) return; for (let i = 0; i < n; i++) addBot(-1); }
  for (const b of MP.bots) b.first = true; mpSync(); NET.send('start', o); mpStart(0, o);
}
for (const b of document.querySelectorAll('#d-modes button')) b.onclick = () => { $('d-mode').value = b.value; $('d-mode').onchange(); };
$('n-swap').onclick = () => { if (NET.host) swapTeam(NET.id); else NET.send('team', 0, 1); };
$('n-go').onclick = () => { if (MP.on && !MP.over) return mpMenu(false); if (MP.match) { const m = MP.match.mode; mpQuit(); return findMatch(m); } if (NET.host) dmStart(); };
$('n-solo').onclick = () => { NET.lobby.close(); solo(); };
$('q-play').onclick = () => { $('d-bots').value = DM.bots; solo(); }; // 相手を待つ間、CPU と練習する
function solo() { myName = cleanName($('n-name').value); try { localStorage.setItem('spacefps.name', myName); } catch {} NET.offline(); MP.solo = true; MP.players.clear(); MP.players.set(1, { name: myName, k: 0, d: 0 }); $('n-msg').textContent = ''; dmStart(); }
$('n-lock').onclick = () => { roomLock = !roomLock; NET.send('lock', roomLock ? 1 : 0); mpRoom(); };
$('n-leave').onclick = () => { mpQuit(); NET.lobby.open(); };
// 相手さがし(マッチ)。待っている人数とレートは、対戦の画面を開いている間だけ受け取る
const FIND = { mode: -1, at: 0, n: null, me: null }, MNAME = ['FFA', '1v1', '2v2', '3v3'], NEED = [8, 2, 4, 6];
function findMatch(mode) { myName = cleanName($('n-name').value || myName); try { localStorage.setItem('spacefps.name', myName); } catch {} initAudio(); FIND.mode = mode; FIND.at = performance.now(); $('n-msg').textContent = ''; NET.lobby.join(mode); mpRoom(); }
function stopFind() { FIND.mode = -1; NET.lobby.cancel(); mpRoom(); }
$('q-go').onclick = () => findMatch(+$('d-mode').value); $('q-stop').onclick = stopFind;
NET.lobby.onnews = (k, d) => {
  if (k === '_n') FIND.n = d; if (k === '_me') FIND.me = d; if (k === '_down') { FIND.n = null; }
  if (k === '_bench') { FIND.mode = -1; $('n-msg').textContent = `不正の疑いで外されたため、あと約${d | 0}分は相手を探せません。`; }
  if (k === '_dup') { FIND.mode = -1; $('n-msg').textContent = 'ほかの画面で相手を探しているため、こちらは止めました。'; } if (k === '_old') { FIND.mode = -1; $('n-msg').textContent = 'ゲームが新しくなりました。ページを読み込み直してください。'; }
  if (k === '_match' && d?.code) { FIND.mode = -1; NET.lobby.close(); if (MP.solo) mpQuit('', true); /* 練習を切り上げる */ if (document.hidden) document.title = '● 相手が見つかりました'; SFX.wave(); mpConnect(() => NET.enter(d.code, d.tok), '相手が見つかりました。つないでいます…'); }
  if (!$('p-rank').hidden) { if (k === '_me') NET.lobby.top(); if (k === '_top' && Array.isArray(d?.l)) { RANK.d = d; RANK.bad = false; drawRank(); } if (k === '_down') { RANK.bad = true; drawRank(); } if (k === '_old') { RANK.d = null; drawRank(); $('r-none').textContent = 'ゲームが新しくなりました。ページを読み込み直してください。'; } }
  if (!$('p-net').hidden) mpRoom();
};
NET.onrate = d => { if (!MP.match || !Number.isFinite(d?.to)) return; MP.rate = d; const n = d.to - d.from; if (MP.over) banner(`${$('banner').textContent}  レート ${d.to}(${n >= 0 ? '+' : ''}${n})`); mpRoom(); };
setInterval(() => { // 全員そろうか8秒たったら、自動で始める
  if (FIND.mode >= 0) drawFind(); $('wait').hidden = !(MP.solo && FIND.mode >= 0); if (!$('wait').hidden) $('wait').textContent = `練習中 ・ ${$('q-title').textContent.trim()}  ${$('q-n').textContent} ${$('q-need').textContent}`; const m = MP.match; if (!m || !NET.open || MP.on) return; const w = performance.now() - m.at;
  if (NET.host && (humans() >= m.n || w > 8000)) { if (!m.rated || humans() > 1) { dmStart(); return; } }
  if (w > (NET.host ? 9000 : 16000)) { mpQuit(); findMatch(m.mode); $('n-msg').textContent = '相手がつながらなかったため、もう一度探しています。'; }
}, 300);
// ランキング
const RANK = { d: null, m: 0 };
function drawRank() {
  const d = RANK.d, m = RANK.m, l = d?.l?.[m] || [], me = d?.me?.[m], tb = $('r-body'); const place = i => { while (i && l[i - 1]?.[1] === l[i]?.[1]) i--; return i; }; /* 同じレートは同じ順位 */ tb.textContent = ''; for (const b of document.querySelectorAll('#r-tabs button')) b.setAttribute('aria-pressed', +b.value === m);
  l.forEach((e, i) => { const tr = document.createElement('tr'); if (me?.i === i) tr.className = 'me'; const n = place(i); if (n < 3) tr.classList.add('t' + (n + 1)); for (const v of [n + 1, cleanName(e[0]), e[1], e[2]]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); } tb.append(tr); });
  $('r-none').textContent = !d ? (RANK.bad ? 'つながりません。もう一度つないでいます…' : '読み込み中…') : l.length ? '' : 'まだ誰も載っていません。最初の1人になろう。';
  $('r-me').textContent = !d ? '' : `${MNAME[m]} のあなたのレート ${me.r}  ・  ` + (!d.on ? 'ログインすると載ります' : d.hide ? '載せない設定です' : me.i >= 0 ? `${(me.i < l.length ? place(me.i) : me.i) + 1}位` : me.g < d.min ? `あと${d.min - me.g}試合で載ります` : '圏外');
  $('r-showrow').hidden = !d?.on; if (d) $('r-show').checked = !d.hide;
}
for (const b of document.querySelectorAll('#r-tabs button')) b.onclick = () => { RANK.m = +b.value; drawRank(); };
$('r-open').onclick = () => { RANK.d = null; RANK.bad = false; $('p-main').hidden = true; $('p-rank').hidden = false; drawRank(); if (NET.lobby.up) NET.lobby.top(); else NET.lobby.open(); $('r-back').focus(); };
$('r-back').onclick = () => { if (FIND.mode < 0) NET.lobby.close(); $('p-rank').hidden = true; $('p-main').hidden = false; $('r-open').focus(); };
$('r-show').onchange = () => NET.lobby.top(!$('r-show').checked);
// ログイン: 最初の画面と、対戦画面の名前の下に出す。各社の設定が済んでいるときだけ
const LOGIN = { google: 'Google', discord: 'Discord', apple: 'Apple' }; let eraseAt = -9e9, loginMsg = '';
function drawLogin() {
  const A = NET.auth, by = (A.me.by || []).filter(p => LOGIN[p]), box = $('a-btns'); $('a-row').hidden = !A.list.length; box.textContent = '';
  $('a-info').textContent = A.me.on ? `ログイン中(${by.map(p => LOGIN[p]).join('、')})` : 'ログイン(レートと名前を引き継げます)';
  const add = (t, f, sub, to = box) => { const b = document.createElement('button'); b.textContent = t; if (sub) b.className = 'sub'; b.onclick = f; to.append(b); };
  { const m = $('m-btns'); $('m-login').hidden = !A.list.length; m.textContent = ''; $('m-info').textContent = loginMsg || (A.me.on ? `${by.map(p => LOGIN[p]).join('、')}でログイン中` : 'レートやスキンを、ほかのPCでも使えます'); if (A.me.on) add('ログアウト', () => A.end('logout'), true, m); else for (const p of A.list) if (LOGIN[p]) add(`${LOGIN[p]}でログイン`, () => A.login(p), false, m); }
  for (const p of A.list) if (LOGIN[p] && !by.includes(p)) add(A.me.on ? `${LOGIN[p]}も追加` : `${LOGIN[p]}でログイン`, () => A.login(p), A.me.on);
  if (A.me.on) { add('ログアウト', () => A.end('logout'), true); const sure = performance.now() - eraseAt < 6000; add(sure ? '本当に削除する' : '削除', () => { if (performance.now() - eraseAt < 6000) { eraseAt = -9e9; A.end('erase'); } else { eraseAt = performance.now(); $('n-msg').textContent = `アカウントを削除すると、レートと、${SK.free ? '手に入れた' : '購入した'}スキンも消えて元に戻せません。続けるなら「本当に削除する」を押してください。`; drawLogin(); setTimeout(drawLogin, 6100); } }, true); }
}
NET.onxp = d => { if (!d || !MP.on) return; if (SK.free) { d.won = []; d.gift = false; } const I = window.FPSItems, a = I.tier(d.from), b = I.tier(d.to); setTimeout(() => { feed(`+${d.add | 0} XP`, d.full ? '今日の上限に達しました' : b > a ? `バトルパス ${b}段` : 'バトルパス'); $('n-msg').textContent = `バトルパス +${d.add | 0} XP${b > a ? `  ${b}段になりました` : ''}${d.full ? '(今日の上限に達しました)' : ''}`; }, 900); setTimeout(() => { for (const id of d.won || []) feed(I.by[id].name, 'スキンを獲得'); if (d.gift) feed('有料パスを獲得', 'リリース記念'); const w = [...(d.won || []).map(id => `${I.SLOTS[I.by[id].slot]}「${I.by[id].name}」`), ...(d.gift ? ['リリース記念の有料パス'] : [])]; if (w.length) $('n-msg').textContent += `  ${w.join('、')}を手に入れました`; }, 1000); SK.load(); };
SK.load().then(() => SK.want());
NET.auth.onchange = (msg, fresh) => { if (fresh || (msg && !NET.auth.me.on)) SK.load(); loginMsg = NET.auth.me.on ? '' : msg; if (msg) $('n-msg').textContent = msg; if (fresh && NET.auth.me.name) { myName = cleanName(NET.auth.me.name); $('n-name').value = myName; try { localStorage.setItem('spacefps.name', myName); } catch {} } else if (fresh && myName) NET.auth.load(myName); drawLogin(); syncConf(); };
NET.auth.load(); store.set('home', location.pathname === '/play' ? 1 : 0); // ログインのあと、同じ版へ戻るため
$('n-name').addEventListener('change', () => { if (NET.auth.me.on) NET.auth.load(cleanName($('n-name').value)); });
function drawFind() {
  const m = FIND.mode, s = Math.floor((performance.now() - FIND.at) / 1000), n = FIND.n ? Math.max(1, FIND.n.w[m]) : 0; $('q-title').textContent = `${MNAME[m]} の相手を探しています  ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('q-n').textContent = n || '…'; $('q-need').textContent = `/ ${NEED[m]}人`; $('q-note').textContent = !NET.lobby.up ? '対戦サーバーにつないでいます…' : m > 1 ? '12秒待ってもそろわなければ、空いた枠にCPUを入れて始めます。あとから来た人は、CPUと交代で入ります。' : m ? 'レートが近い人から探し、待つほど範囲を広げます。1分たつと、レートに関係なく当たります。' : 'レートが近い人を集めています。8人そろうとすぐ、3人なら15秒、2人なら30秒ほどで始まります。';
}

// ───────── メインループ ─────────
reset(); showBest(); showSettings(); applyGraphics(); sun.shadow.needsUpdate = true;
let fpsN = 0, fpsT = 0;
let last = performance.now(), menuT = 0, skOn = false;
function frame(now) {
  requestAnimationFrame(frame);
  fpsN++; if (now - fpsT > 500) { if (S.fps) $('fps').textContent = Math.round(fpsN * 1000 / (now - fpsT)) + ' FPS'; fpsT = now; fpsN = 0; }
  const raw = now - last, dt = clamp(raw / 1000, 0, .05); last = now;
  if (raw > 1500 && state === 'play' && !MP.menu && !document.hidden) note(`${(raw / 1000).toFixed(1)}秒止まった`); checkLock(now);
  if (MP.solo && MP.menu && !MP.over) MP.t0 += raw; else if (state === 'play') { if (guard(() => update(dt), '進行')) bad = 0; else if (++bad > 90) rescue(); } // 1人用はメニュー中に止まる
  guard(() => { if (state !== 'pause') { effects(dt); SK.update(dt, SK.open ? SK.stand.vc : camera); } }, '演出'); guard(() => {
  if (state === 'menu') { menuT += dt * .06; camera.position.set(Math.sin(menuT) * 44, 15, Math.cos(menuT) * 44); camera.lookAt(-6, 6, -8); sky.position.copy(camera.position); }
  else if (state !== 'pause') { placeCamera(dt); hud(dt); }
  if (ac) { if (state === 'play') updateListener(); updateHums(state === 'play' && !MP.over && !(MP.solo && MP.menu)); } }, '画面'); guard(() => {
  if (SK.open === 'skin') { SK.render(renderer, dt); skOn = true; } else { if (skOn) { skOn = false; resize(); } composer.render(); } }, '描画');
}
requestAnimationFrame(frame);
{ const t = document.body.textContent + WEAPONS.map(w => w.name).join('') + '0123456789首位残機秒次襲来無低重力戻正常損傷危険勝利使用可能あと人連続撃破脱落ウェーブまもなく足場へ軌道砲着弾落下した';
  await Promise.race([Promise.all(['400 20px "WDXL Lubrifont JP N"', '500 20px "M PLUS 1"', '400 20px Oxanium', '700 20px Oxanium'].map(f => document.fonts.load(f, t).catch(() => 0))), new Promise(r => setTimeout(r, 4000))]); }
$('go').disabled = false; $('go').textContent = '出撃する';
// 動作確認用
if (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || window.FPS_DEV) window.__fps = { SK, wear, body4, redress, fxKill, CFG, updateUnder, underGrid, crossCode, readCross, cleanCross, drawCross, mpDie, throwNade, melee, callStrike, hums, heard, at, ears, press, realKey, updateHums, updateListener, dnums, damageEnemy, SFX, explode, reload, get ac() { return ac; }, get master() { return master; }, initAudio, fovToH, fovFromH, FOVS, vfov, get time() { return time; }, botUpdate, mpUpdate, dmStart, NET, MP, PVP, mpStart, mpFinish, mpSpawn, rockets, S, GAMES, applyGraphics, showSettings, degPerCount, cm360, camera, scene, sun, get G() { return G; }, get state() { return state; }, pl, keys, mouse, enemies, bolts, solids, setTeams, swapTeam, teamOf, mates, spawn, update, effects, placeCamera, hud, fire, startWave, selectWeapon, canSee, begin, wells, corpses, throwNade, callStrike, melee, hurt, renderer, render: () => composer.render() };
})();
