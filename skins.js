'use strict';
// スキン、倒したときの演出、着せ替えとバトルパスの画面。game.js から部品を受け取って動く
window.FPSkins = ({ THREE, $, NET, models, unpack, esc, S }) => {
const F = window.FPSItems, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const SLOT = ['r', 'g', 'l', 'b'], DEF = { s: 's00', r: 'r00', g: 'g00', l: 'l00', b: 'b00' }, GUN = { r: 'rifle', g: 'shotgun', l: 'launcher' }, ALL = !!window.FPS_ALL; // FPS_ALL: 手元で見た目を確かめるとき
const K = { me: { own: {}, eq: { ...DEF }, xp: {}, prem: {} }, looks: new Map(), on: false, open: '', onown() {}, onblade() {} };
// ───── モデルの読み込み(使うときに1つずつ)─────
const wait = {}, got = {};
const load = id => wait[id] ||= (async () => {
  await new Promise((ok, ng) => { const t = document.createElement('script'); t.src = `assets/s/${id}.js`; t.onload = () => { t.remove(); ok(); }; t.onerror = () => { t.remove(); ng(new Error(id)); }; document.head.append(t); });
  const b = Uint8Array.from(atob(window.ASSETS[id]), c => c.charCodeAt(0)); delete window.ASSETS[id]; const m = (await unpack(b)).scene;
  m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.name !== 'glow') o.material.envMapIntensity = 1.5; } }); return got[id] = m;
})().catch(e => { delete wait[id]; throw e; });
K.model = id => id === 's00' || !id ? models.soldier : got[id] || (load(id).catch(() => {}), null); // まだなら null。読み終わったら次に聞かれたとき返す
// ───── 銃の模様 ─────
const GL = `
uniform vec3 pa, pb, pc, pg; uniform vec4 pk; uniform float pt, pv; varying vec3 vO, vON; varying vec2 vK;
float h1(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float h2(vec2 p) { return h1(vec3(p, 3.7)); }
float ns(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float fb(vec3 p) { return ns(p) * .55 + ns(p * 2.1 + 5.) * .28 + ns(p * 4.3 + 9.) * .17; }
vec2 vor(vec2 q, out vec2 id) { vec2 n = floor(q), f = fract(q); float a = 9., b = 9.; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { vec2 g = vec2(i, j), o = vec2(h2(n + g), h2(n + g + 31.)); float d = length(g + o - f); if (d < a) { b = a; a = d; id = n + g; } else if (d < b) b = d; } return vec2(a, b); }
vec3 paintOf(vec3 P, out float em) {
  vec3 n = abs(normalize(vON)); vec2 q = n.x > max(n.y, n.z) ? P.zy : n.y > n.z ? P.zx : P.xy; float k = pk.z, T = pk.w; q *= k; vec3 p = P * k, c = pa; em = 0.;
  if (T < 1.5) { c = mix(pa, pb, smoothstep(.49, .51, fb(p * 13.))); c = mix(c, pc, smoothstep(.58, .6, fb(p * 15. + 40.))); }
  else if (T < 2.5) { float w = sin((q.x + q.y * .7) * 95. / k + (k > 1.25 ? fb(p * 11.) * 11. : 0.)); c = mix(pa, pb, smoothstep(-.08, .08, w)); c = mix(c, pc, smoothstep(.16, .1, abs(w - (k > 1.25 ? .35 : 0.))) * (k > 1.25 ? .25 : 1.)); }
  else if (T < 3.5) { vec2 s = vec2(1., 1.732), u = q * 34., a = mod(u, s) - s * .5, b = mod(u - s * .5, s) - s * .5, g = dot(a, a) < dot(b, b) ? a : b, i = u - g; vec2 ag = abs(g); float d = .5 - max(dot(ag, vec2(.5, .866)), ag.x), r = h2(floor(i * 3.)); c = mix(pb, mix(pa, pc, step(.8, r)), smoothstep(.03, .07, d)); em = smoothstep(.05, .02, d) * .55 + step(.93, r) * smoothstep(.05, .1, d) * (.35 + .35 * sin(pt * 2. + r * 90.)); }
  else if (T < 4.5) { vec2 u = q * 62., i = floor(u), f = fract(u) - .5; float r = h2(i), l = r < .4 ? abs(f.y) : r < .72 ? abs(f.x) : r < .86 ? abs(length(f - .5) - .5) : 9.; float w = smoothstep(.13, .07, l), o = r > .92 ? smoothstep(.32, .26, length(f)) : 0.; c = mix(mix(pa, pb, fb(p * 9.)), pc, max(w * .8, o)); em = w * (.35 + .9 * smoothstep(.75, 1., sin(q.x * 40. - pt * 3. + r * 6.))) + o * .5; }
  else if (T < 5.5) { vec2 u = q * vec2(26., 52.); float a = 0.; c = pa; for (int j = 3; j >= 0; j--) { float y = floor(u.y) + float(j) - 1.; vec2 g = vec2(fract(u.x + mod(y, 2.) * .5) - .5, (u.y - y) * .5); float d = length(g) * 2.; if (d < 1. && g.y > -.001 + 0.) { float r = fract(d * 3.); c = mix(pa, pb, smoothstep(.35, .45, r) * smoothstep(1., .92, r)); c = mix(c, pc, smoothstep(.93, .97, d)); } } }
  else if (T < 6.5) { float f = fb(p * 7.), v = abs(sin(q.x * 15. + q.y * 9. + f * 13.)); c = mix(pb, pa, smoothstep(0., .55, v)); float w = smoothstep(.035, .0, abs(fb(p * 10. + 20.) - .5)); c = mix(c, pc, w * .9); }
  else if (T < 7.5) { float f = fb(p * 6. + vec3(0, 0, pt * .06)), g = fb(p * 9. - vec3(pt * .05, 0, 3.)); c = mix(pa, pb, smoothstep(.3, .62, f)); c = mix(c, pc, smoothstep(.52, .78, g) * smoothstep(.35, .65, f)); em = smoothstep(.55, .8, g) * smoothstep(.4, .7, f) * .5; for (int i = 0; i < 2; i++) { vec2 u = q * (55. + float(i) * 45.), id = floor(u); float r = h2(id + float(i) * 17.); vec2 o = fract(u) - vec2(.3 + r * .4, .3 + fract(r * 7.) * .4); float s = step(.72, r) * smoothstep(.2, .0, length(o)) * (.6 + .4 * sin(pt * 3. + r * 60.)); c += s; em += s * 1.6; } }
  else if (T < 8.5) { float f = fb(p * 12. + vec3(0, pt * .05, 0)), w = smoothstep(.06, .0, abs(f - .5)), l = smoothstep(.17, .0, abs(f - .5)); c = mix(mix(pa, pb, fb(p * 40.)), pc, w); em = (w * 1.5 + l * .3) * (.75 + .25 * sin(pt * 1.7 + P.z * 20.)); }
  else if (T < 9.5) { float f = fb(p * 9. + vec3(pt * .08)), g = fb(p * 21. + 7.), w = smoothstep(.028, .0, abs(f - .5 + (g - .5) * .22)); c = mix(mix(pa, pb, g), pc, w); em = w * (.7 + .9 * step(.55, fract(sin(floor(pt * 9.) * 12.9) * 43.7))); }
  else if (T < 10.5) { vec2 u = q * 30.; float a = abs(fract(u.y) - .5), b = abs(fract(u.x * .866 + u.y * .5) - .5), d = abs(fract(u.x * .866 - u.y * .5) - .5), m = max(max(a, b), d), s = step(.5, fract((floor(u.y) + floor(u.x * .866 + u.y * .5) + floor(u.x * .866 - u.y * .5)) * .5)); c = mix(pa, mix(pa, pb, .28), s); c = mix(c, pb, smoothstep(.455, .475, m)); float x = min(min(a, b), d); c = mix(c, pc, smoothstep(.03, .015, x) * .7); }
  else if (T < 11.5) { vec2 id; vec2 u = k > .99 ? q * 38. : q * 26. ; float d, r; if (k > .99) { d = vor(u, id).x; r = h2(id); c = mix(pa, pb, smoothstep(.36, .31, d) * step(.12, r)); c = mix(c, pc, smoothstep(.2, .16, d)); } else { u.x += mod(floor(u.y), 2.) * .5; id = floor(u); r = h2(id); d = length(fract(u) - .5); c = mix(pa, r > .5 ? pb : pc, smoothstep(.33, .3, d)); } }
  else if (T < 12.5) { vec2 i = floor(q * 78.); vec3 g = vec3(i / 78., floor(p.x * 30.) * .02); float f = fb(g * 12.); c = f < .44 ? pb : f < .53 ? pa : f < .6 ? mix(pa, pb, .5) : pc; }
  else if (T < 13.5) { float f = fb(p * 11.), g = fb(p * 34.); c = mix(pa, pc, g * .5); c = mix(c, pb * (.6 + g), smoothstep(.5, .58, f + g * .1)); }
  else if (T < 14.5) { vec2 u = q * 24.; float t = pt * .5, w = 0.; for (int i = 0; i < 3; i++) { float a = float(i); u += vec2(sin(u.y * 1.3 + t + a), cos(u.x * 1.1 - t + a * 2.)) * .55; w += .33 / max(.12, abs(sin(u.x + a) + cos(u.y - a))); } w = clamp(w * .32 - .1, 0., 1.); c = mix(mix(pa, pb, fb(p * 7.)), pc, w * w); em = w * w * w * .55; }
  else if (T < 15.5) { vec2 id, d = vor(q * 24. + fb(p * 5.), id); float r = h2(id), e = d.y - d.x; c = mix(pb, pa, r); c = mix(c, pc, step(.86, r) * .55 + smoothstep(.09, .02, e) * .8); c *= .8 + .5 * smoothstep(.0, .5, dot(fract(q * 24.) - .5, vec2(cos(r * 6.3), sin(r * 6.3))) + .4); em = smoothstep(.06, .0, e) * .4 + step(.93, r) * .2; }
  else if (T < 16.5) { c = mix(pa, pb, smoothstep(-.35, .2, q.x + (fb(p * 6.) - .5) * .3)); for (int i = 0; i < 2; i++) { float s = 20. + float(i) * 15.; vec2 u = q * s + float(i) * 7.3, id = floor(u); float r = h2(id + float(i) * 9.), a0 = r * 6.3; vec2 o = fract(u) - vec2(.38 + fract(r * 13.) * .24, .38 + fract(r * 29.) * .24); if (r > .35) { float a = atan(o.y, o.x) + a0, l = length(o), e = .15 + .2 * pow(abs(cos(a * 2.5)), .6) - .05 * smoothstep(.93, 1., abs(cos(a * 2.5))); c = mix(c, mix(pc, vec3(1.), .35 * smoothstep(.0, .3, l)), smoothstep(e, e - .035, l)); c = mix(c, pc * .55, smoothstep(.06, .03, l)); } } }
  else { vec2 u = q * vec2(30., 44.); c = pb; for (int j = 2; j >= 0; j--) { float y = floor(u.y) + float(j) - 1.; vec2 g = vec2(fract(u.x + mod(y, 2.) * .5) - .5, (u.y - y) * .62); float d = length(g * vec2(1.05, .8)) * 1.75; if (d < 1. && g.y > 0.) { float r = h2(vec2(floor(u.x + mod(y, 2.) * .5), y)); c = mix(pa * (.7 + r * .7), pb, smoothstep(.45, .95, d)); c = mix(c, pc, smoothstep(.84, .92, d) * smoothstep(1., .95, d) + step(.93, r) * .5); em = smoothstep(.86, .93, d) * smoothstep(1., .96, d) * .25; } } }
  return c; }
`;
const clock = { value: 0 }, col = x => new THREE.Color(x);
const PLAIN = { a: 0, b: 0, c: 0, g: 0, m: 0, r: 0, k: 1, p: -1 };
function skinMat(base, x, bare) { // bare: 着せ替えの画面で、手と腕を隠す
  // もとの材質に模様を重ねる。手(vK が 0)はそのまま
  const m = base.clone(); m.vertexColors = false; const u = { pa: { value: col(x.a) }, pb: { value: col(x.b) }, pc: { value: col(x.c) }, pg: { value: col(x.g) }, pk: { value: new THREE.Vector4(x.m, x.r, x.k, x.p) }, pt: clock, pv: { value: bare ? 1 : 0 } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 mask; varying vec3 vO, vON; varying vec2 vK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vON = normal; vK = mask.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GL).replace('#include <map_fragment>', `#include <map_fragment>
      float skEm = 0., skOn = step(.5, vK.x + vK.y); if (pv > .5 && skOn < .5) discard; if (pk.w < 0.) skOn = 0.; vec3 skC = paintOf(vO, skEm); float skL = dot(diffuseColor.rgb, vec3(.3333)); diffuseColor.rgb = mix(diffuseColor.rgb, skC * (vK.x > .5 ? clamp(skL / .2, .55, 1.35) : clamp(skL / .055, .5, 1.25) * .62), skOn);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, clamp(pk.y + (roughnessFactor - .45) * .35, .05, 1.), skOn);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, min(pk.x, .7), skOn);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pg * skEm * skOn * 1.15;'); };
  m.customProgramCacheKey = () => 'fps-skin'; return m;
}
for (const g of Object.values(GUN)) models[g].traverse(o => { const a = o.isMesh && o.geometry.attributes.color; if (a) { o.geometry.setAttribute('mask', a); o.geometry.deleteAttribute('color'); o.material.vertexColors = false; } });
K.paint = (m, id, bare) => { const x = F.by[id]; m.traverse(o => { if (!o.isMesh || !o.geometry.attributes.mask) return; const b = o.userData.base ||= o.material; if (o.material !== b) o.material.dispose(); o.material = x && x.p ? skinMat(b, x, bare) : bare ? skinMat(b, PLAIN, true) : b; }); }; // 銃に模様を付ける、戻す
K.glow = (id, i, def) => { const x = F.by[(id === NET.id ? K.me.eq : K.looks.get(id) || DEF)[SLOT[i]]]; return x && x.rar ? x.g ?? x.c : def; }; // 弾と刃の光の色
K.eq = id => id === NET.id || !id ? K.me.eq : K.looks.get(id) || DEF;
// ───── 兵士 ─────
// 暗い服でも見つけやすさが変わらないよう、輪郭を敵味方の色で光らせる。当たり判定はどのスキンでも同じ
K.dress = (m, color, glow) => m.traverse(o => { if (!o.isMesh || !o.material.isMeshStandardMaterial) return; const t = o.material = o.material.clone(), rim = { value: col(color) };
  t.color.set(0xffffff).lerp(col(color), .4); t.emissive.set(color); t.emissiveIntensity = glow * .8;
  t.onBeforeCompile = s => { s.uniforms.rim = rim; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rim;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += rim * (pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 1.8) * 1.15 + .15);'); }; t.customProgramCacheKey = () => 'fps-rim'; });
const sils = {}; K.sil = id => { if (id === 'b00' || !id) return null; const x = window.FPSBlades?.[id]; if (!x) return null; return sils[id] ||= { x, geo: x.s.map(p => new THREE.ExtrudeGeometry(new THREE.Shape(p.map(q => new THREE.Vector2(...q))), { depth: .009, bevelEnabled: false }).translate(0, 0, -.0045).rotateY(-Math.PI / 2).scale(1.5, 1.5, 1.5)) }; }; // ほかの人が持つブレードの形
// ───── 倒したときの演出 ─────
const dot = f => { const c = document.createElement('canvas'); c.width = c.height = 64; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }, rad = (x, st) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [a, c] of st) g.addColorStop(a, c); x.fillStyle = g; x.fillRect(0, 0, 64, 64); };
const TEX = { glow: dot(x => rad(x, [[0, '#fff'], [.25, '#ffffffb0'], [.6, '#ffffff38'], [1, '#fff0']])), bubble: dot(x => { rad(x, [[0, '#ffffff10'], [.7, '#ffffff22'], [.88, '#ffffffd0'], [.95, '#ffffff90'], [1, '#fff0']]); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(21, 19, 6, 4, -.7, 0, 7); x.fill(); }) }; // いつもカメラを向く、ふちのやわらかい粒
const G_ = { glow: new THREE.PlaneGeometry(1, 1), bubble: new THREE.PlaneGeometry(1, 1), box: new THREE.BoxGeometry(1, 1, 1), ball: new THREE.IcosahedronGeometry(.5, 1), coin: new THREE.CylinderGeometry(.5, .5, .14, 14), shard: new THREE.OctahedronGeometry(.5).scale(.45, 1, .45), leaf: new THREE.CircleGeometry(.5, 6).scale(.7, 1, 1), ring: new THREE.TorusGeometry(1, .014, 8, 72), sph: new THREE.SphereGeometry(1, 24, 16) };
// n 数、g 形、c 色、z 大きさ、v 速さ、w 重力、d 抵抗、t 秒数、go 動き方(out 飛び散る / in 吸い込まれる / up 昇る / bolt 落雷)、add 光る、ring 広がる輪、orb 中心の球、body 体の変化、after 体が消えるまで
const FXP = {
  hole: { n: 130, g: 'box', c: [0x9a4cff, 0x5a20d0, 0xc060ff], z: .07, v: 3, t: 1.25, go: 'in', add: 1, orb: [0x000000, .42, 1.15], ring: [0xb080ff, 1, 1], body: 'suck', after: 1.05, end: [0xc8a0ff, 3] },
  ice: { n: 48, g: 'shard', c: [0xcff4ff, 0x8fdcff, 0xffffff], z: .26, v: 5.5, w: 7, d: 1.2, t: 1.5, go: 'out', lag: .55, body: 'ice', after: .55, ring: [0xa8ecff, .9, 1.4] },
  fire: { n: 150, g: 'glow', c: [0xff5a10, 0xff9a20, 0xe02806], z: .75, v: 1.5, t: 1.2, go: 'up', add: 1, body: 'char', after: 1.1 },
  volt: { n: 44, g: 'box', c: [0xfff6b0, 0x9fd8ff, 0xffffff], z: .07, v: 9, w: 5, d: 1.5, t: .9, go: 'out', add: 1, bolt: 0xe8f4ff, ring: [0xbfe4ff, .5, 2.4], body: 'char', after: .8 },
  saku: { n: 90, g: 'leaf', c: [0xffb8d2, 0xff8fb8, 0xfff0f5], z: .15, v: 3.2, w: .7, d: 1.6, t: 2.4, go: 'out', swirl: 2.4, body: 'fade', after: .3 },
  conf: { n: 110, g: 'leaf', c: [0xff4a7a, 0x40d8ff, 0xffd840, 0x70f080, 0xc080ff], z: .13, v: 7, w: 4, d: 1.7, t: 2.2, go: 'out', lift: 3, body: 'hide', after: 0, ring: [0xffe080, .5, 1.6] },
  pix: { n: 120, g: 'box', c: [0x10d080, 0x108060, 0x50f0b0], z: .15, v: 1.5, w: -1.6, d: .8, t: 1.6, go: 'out', grid: 1, add: 1, body: 'hide', after: 0 },
  gold: { n: 56, g: 'coin', c: [0xffd040, 0xffb020, 0xfff0a0], z: .2, v: 5, w: 9, d: .5, t: 1.8, go: 'out', lift: 3, lag: .75, body: 'gold', after: .75 },
  nova: { n: 64, g: 'shard', c: [0xffffff, 0xffe090, 0xffa040], z: .14, v: 13, d: 2.4, t: 1.1, go: 'out', add: 1, orb: [0xfff4d0, 1.1, .4], ring: [0xffd080, .7, 4], ring2: 1, body: 'hide', after: .05, end: [0xffe0a0, 6] },
  bub: { n: 46, g: 'bubble', c: [0x9fe8ff, 0xd8c8ff, 0xc8fff0], z: .3, v: 1.3, w: -1.3, d: .9, t: 2.2, go: 'out', grid: 1, clear: 1, body: 'fade', after: .5 },
  crys: { n: 30, g: 'shard', c: [0xc88aff, 0x8a40e0, 0xf0d8ff], z: .6, v: 6, w: 6, d: 1, t: 1.7, go: 'grow', lag: .7, body: 'crys', after: .75, ring: [0xc890ff, .7, 1.6] },
  soul: { n: 60, g: 'glow', c: [0x30ff90, 0x70ffc0, 0x20c080], z: .34, v: 2, t: 1.9, go: 'up', add: 1, ghost: 0x70ffc0, body: 'dark', after: .4 },
};
const live = [], O = new THREE.Object3D(), q3 = V();
function setBody(m, how) { m.traverse(o => { if (!o.isMesh) return; const s = o.material.isMeshStandardMaterial; o.material = o.material.clone(); const t = o.material; if (!s) { if (how !== 'gold') t.color.multiplyScalar(.2); return; } t.onBeforeCompile = () => {}; t.customProgramCacheKey = () => ''; t.needsUpdate = true;
  if (how === 'gold') { t.map = null; t.color.set(0xffb828); t.metalness = 1; t.metalnessMap = null; t.roughness = .22; t.roughnessMap = null; t.emissive.set(0x6a3c00); t.emissiveIntensity = .5; } else if (how === 'ice') { t.map = null; t.color.set(0xbfeaff); t.roughness = .06; t.roughnessMap = null; t.emissive.set(0x3a90c0); t.emissiveIntensity = .5; } else if (how === 'crys') { t.map = null; t.color.set(0x8a3ae0); t.roughness = .08; t.roughnessMap = null; t.emissive.set(0x6020c0); t.emissiveIntensity = .6; } else if (how === 'char' || how === 'dark') { t.color.multiplyScalar(.12); t.emissiveIntensity = 0; } }); }
K.fx = (scene, name, pos, body) => { // body: 倒れた人の体(なければ光だけ)。戻り値は体を残す秒数
  const X = FXP[name]; if (!X) return 0; while (live.length > 7) drop(live[0]); const e = { scene, X, name, pos: pos.clone(), body, t: 0, parts: [], add: [] }, n = Math.round(X.n * (S.preset === 'low' ? .6 : 1));
  const im = e.im = new THREE.InstancedMesh(G_[X.g], new THREE.MeshBasicMaterial({ transparent: !!(X.add || X.clear), map: TEX[X.g] || null, opacity: X.clear ? .9 : 1, blending: X.add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !X.add && !X.clear, side: X.g === 'leaf' ? THREE.DoubleSide : THREE.FrontSide }), n); im.frustumCulled = false; const c = new THREE.Color();
  for (let i = 0; i < n; i++) { const a = rand(6.283), y = rand(-.95, .85), r = X.go === 'in' ? rand(1.4, 2.9) : rand(.05, .38), p = { p: V(Math.cos(a) * r, y, Math.sin(a) * r), a, r, y, v: V().randomDirection().multiplyScalar(X.v * rand(.35, 1)), s: X.z * rand(.5, 1.3), t0: (X.lag || 0) + (X.go === 'up' || X.go === 'in' ? rand(.45) : rand(.06)), life: X.t * rand(.6, 1), rx: rand(6), ry: rand(6), sp: rand(-9, 9) };
    if (X.lift) p.v.y += X.lift * rand(.4, 1.2); if (X.grid) { p.p.set(Math.round(p.p.x * 6) / 6, Math.round(p.p.y * 6) / 6, Math.round(p.p.z * 6) / 6); p.t0 += (y + 1) * .32; } if (X.go === 'grow') { p.p.y = -.95 + rand(.4); p.t0 = rand(.35); } e.parts.push(p); im.setColorAt(i, c.set(X.c[i % X.c.length]).multiplyScalar(X.g === 'glow' ? .8 : X.add ? 1.1 : 1.05)); }
  scene.add(im); const mesh = (g, cc, add = true, op = 1) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col(cc).multiplyScalar(add ? .8 : 1), transparent: true, opacity: op, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: !add, side: THREE.DoubleSide })); m.position.copy(pos); scene.add(m); e.add.push(m); return m; };
  if (X.ring) { e.ring = mesh(G_.ring, X.ring[0]); e.ring.rotation.x = Math.PI / 2 + (name === 'hole' ? .35 : 0); } if (X.ring2) { e.ring2 = mesh(G_.ring, X.ring[0]); e.ring2.rotation.y = .6; } if (X.orb) e.orb = mesh(G_.sph, X.orb[0], name !== 'hole');
  if (X.bolt) { const pts = []; for (let b = 0; b < 3; b++) { let q = V(rand(-1.2, 1.2) * b, 13, rand(-1.2, 1.2) * b); for (let i = 1; i <= 9; i++) { const w = V(q.x * .72 + rand(-.55, .55), 13 - i * 1.55, q.z * .72 + rand(-.55, .55)); if (i === 9) w.set(rand(-.2, .2), -.9, rand(-.2, .2)); pts.push([q, w]); q = w; } } e.bolt = pts.map(([a, b]) => { const m = mesh(G_.box, X.bolt); m.position.copy(pos).add(q3.copy(a).lerp(b, .5)); m.lookAt(q3.copy(b).add(pos)); m.scale.set(.075, .075, a.distanceTo(b)); return m; }); }
  if (X.ghost && body) { const g = body.clone(); g.traverse(o => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: X.ghost, transparent: true, opacity: .22, blending: THREE.AdditiveBlending, depthWrite: false }); }); scene.add(g); e.ghost = g; }
  if (body) { if (['ice', 'gold', 'crys', 'char', 'dark'].includes(X.body)) setBody(body, X.body); if (X.body === 'hide') body.visible = false; e.sc = body.scale.x; } live.push(e); return X.after || .01;
};
function drop(e) { live.splice(live.indexOf(e), 1); e.scene.remove(e.im); e.im.material.dispose(); e.im.dispose(); for (const m of e.add) { e.scene.remove(m); m.material.dispose(); } if (e.ghost) e.scene.remove(e.ghost); if (e.body) e.body.visible = false; }
K.clear = () => { while (live.length) drop(live[0]); };
K.update = (dt, cam) => { clock.value += dt; for (let j = live.length - 1; j >= 0; j--) {
  const e = live[j], X = e.X; e.t += dt; const t = e.t, k = Math.min(1, t / (X.after || .01)); if (t > X.t + (X.lag || 0) + .5) { drop(e); continue; }
  if (e.body) { if (X.body === 'suck') { e.body.scale.setScalar(Math.max(.001, e.sc * (1 - k ** 2.2))); e.body.rotation.y += dt * (4 + k * 22); e.body.position.lerp(e.pos, Math.min(1, dt * 4)); } else if (X.body !== 'hide' && X.body !== 'fade' && X.body !== 'char') e.body.position.copy(e.pos); if (X.body === 'fade') e.body.scale.setScalar(Math.max(.001, e.sc * (1 - k))); if (X.body === 'char' || X.body === 'dark') e.body.scale.setScalar(Math.max(.001, e.sc * (1 - Math.max(0, k - .6) / .4))); if (k >= 1) e.body.visible = false; }
  e.parts.forEach((p, i) => { const u = (t - p.t0) / p.life; O.position.copy(e.pos); if (u <= 0 || u >= 1) O.scale.setScalar(0); else { let s = p.s * (1 - u ** 3);
    if (X.go === 'in') { const r = p.r * (1 - u) ** .8, a = p.a + u * 6 + (1 / (r + .35)) * 1.2; O.position.add(q3.set(Math.cos(a) * r, p.y * (1 - u) * .5 + Math.sin(a) * r * .18, Math.sin(a) * r)); s *= .6 + u; }
    else if (X.go === 'up') { p.a += dt * 3; const r = p.r * (1.2 - u * .7); O.position.add(q3.set(Math.cos(p.a) * r, p.y + u * p.life * X.v * 1.3, Math.sin(p.a) * r)); s *= Math.sin(Math.min(1, u * 3) * 1.57); }
    else if (X.go === 'grow' && t < X.lag) { O.position.add(q3.set(p.p.x * 1.3, p.p.y + .3 + p.y * .5, p.p.z * 1.3)); s *= Math.min(1, u * 9); }
    else { if (X.d) p.v.multiplyScalar(Math.exp(-X.d * dt)); p.v.y -= (X.w || 0) * dt; if (X.swirl) { p.v.x += Math.cos(t * 3 + p.a) * X.swirl * dt; p.v.z += Math.sin(t * 3 + p.a) * X.swirl * dt; } p.p.addScaledVector(p.v, dt); O.position.add(p.p); }
    O.scale.setScalar(s); O.rotation.set(p.rx + p.sp * t * (X.go === 'grow' && t < X.lag ? 0 : 1), p.ry + p.sp * .6 * t, X.grid ? 0 : p.sp * .3 * t); if (TEX[X.g]) O.quaternion.copy(cam.quaternion); else if (X.grid) O.rotation.set(0, 0, 0); } O.updateMatrix(); e.im.setMatrixAt(i, O.matrix); }); e.im.instanceMatrix.needsUpdate = true;
  if (e.orb) { const [, r, T] = X.orb, u = Math.min(1, t / T); e.orb.scale.setScalar(Math.max(.001, e.name === 'hole' ? r * Math.sin(Math.min(1, u * 1.02) * 3.05) ** .5 || .001 : r * (.3 + u * 1.6))); if (e.name !== 'hole') e.orb.material.opacity = 1 - u; e.orb.visible = u < 1; }
  if (e.ring) { const [, T, r] = X.ring, u = Math.min(1, Math.max(0, t - (X.lag || 0)) / T); if (e.name === 'hole') { e.ring.scale.setScalar(Math.max(.001, 1.05 * Math.sin(Math.min(1, t / 1.15) * 3.05))); e.ring.rotation.z += dt * 8; } else { e.ring.scale.setScalar(.05 + r * Math.sqrt(u)); e.ring.material.opacity = 1 - u; if (e.ring2) { e.ring2.scale.copy(e.ring.scale); e.ring2.material.opacity = 1 - u; } } e.ring.visible = u > 0 && u < 1 || (e.name === 'hole' && t < 1.15); }
  if (e.bolt) { const f = t < .09 || (t > .14 && t < .24) || (t > .3 && t < .34); for (const m of e.bolt) { m.visible = f; m.material.opacity = 1 - t * 2; } }
  if (e.ghost) { e.ghost.position.y += dt * 1.25; e.ghost.scale.multiplyScalar(1 + dt * .12); e.ghost.traverse(o => { if (o.isMesh) o.material.opacity = .22 * Math.max(0, 1 - t / 1.7); }); }
} };
K.fxOf = (id, w) => { const i = w === 6 ? 3 : w; return i >= 0 && i <= 3 ? F.by[K.eq(id)[SLOT[i]]]?.fx || '' : ''; }; // 倒した人の武器と、使った武器の番号から演出を選ぶ
// ───── サーバーとのやりとり ─────
const own = id => ALL || F.owns(K.me, id, K.me.test), home = location.protocol === 'https:' || !!window.FPS_AUTH; let note = '';
const say = t => { note = t; for (const n of ['k-msg', 'v-msg']) $(n).textContent = t; };
K.take = d => { if (!d || !d.own) return; K.me = { ...d, eq: { ...DEF, ...d.eq } }; K.on = true; K.onown(); if (K.open) draw(); };
K.load = async () => { if (!home) return; try { K.take(await NET.shop('me')); } catch { say('持ち物を読み込めませんでした。少し待ってから開き直してください。'); } };
K.want = () => { for (const id of [K.me.eq.s, K.me.eq.b]) if (F.by[id].rar) load(id).catch(() => {}); };
async function equip(id) { const x = F.by[id], was = K.me.eq[x.slot]; K.me.eq[x.slot] = id; K.onown(); say(''); draw(); if (!home || ALL) return; try { K.take(await NET.shop('equip', { id })); NET.look(); } catch { K.me.eq[x.slot] = was; K.onown(); say('装備を保存できませんでした。もう一度押してください。'); draw(); } }
async function buy(id) { const w = window.open('about:blank', 'fps-shop', 'popup,width=560,height=820'); try { const r = await NET.shop('buy', { id }); if (!r.url) throw 0; if (w) w.location.href = r.url; else location.href = r.url; say('開いた画面で支払いを済ませてください。'); } catch { w?.close(); say('購入の画面を開けませんでした。少し待ってから、もう一度押してください。'); } }
addEventListener('storage', e => { if (e.key !== 'spacefps.shop' || !e.newValue) return; say('支払いを確認しています…'); let n = 0; const was = JSON.stringify([K.me.own, K.me.prem]), go = async () => { await K.load(); if (JSON.stringify([K.me.own, K.me.prem]) !== was) { say('購入ありがとうございます。すぐに使えます。'); return; } if (++n < 8) setTimeout(go, 1500); else say('支払いの確認に時間がかかっています。少したってから、この画面を開き直してください。'); }; go(); });
// ───── 画面 ─────
let tab = 's', sel = 's00', view = null, turn = .5, drag = 0, zoom = 1, demo = 0; const yen = n => '¥' + n.toLocaleString('ja-JP');
const TH = 12, thumb = id => { const i = F.items.indexOf(F.by[id]); return `background-position:${(i % TH) / (TH - 1) * 100}% ${Math.floor(i / TH) / (Math.ceil(F.items.length / TH) - 1) * 100}%`; };
function why(x) { if (own(x.id)) return ''; if (x.pass) return `バトルパス ${x.pass[1]}段${x.pass[0] === 'prem' ? '(有料)' : '(無料)'}`; if (x.goal) return `無料: ${x.goal[1]}${F.GOALS[x.goal[0]][1]}`; return yen(x.price); }
function draw() {
  if (K.open === 'pass') return drawPass(); const x = F.by[sel], has = own(sel), eq = K.me.eq[x.slot] === sel, b = $('k-act');
  for (const t of document.querySelectorAll('#k-tabs button')) t.setAttribute('aria-pressed', t.value === tab);
  $('k-grid').innerHTML = F.items.filter(q => q.slot === tab).map(q => `<button class="kc r${q.rar}${own(q.id) ? '' : ' no'}" data-id="${q.id}" aria-pressed="${q.id === sel}"><i style="${thumb(q.id)}"></i><span>${esc(q.name)}</span><small>${K.me.eq[q.slot] === q.id ? '装備中' : own(q.id) ? '' : why(q)}</small></button>`).join('');
  for (const c of document.querySelectorAll('#k-grid .kc')) c.onclick = () => { pick(c.dataset.id); };
  $('k-name').textContent = x.name; $('k-rar').textContent = F.RAR[x.rar]; $('k-rar').className = 'r' + x.rar; $('k-fxn').textContent = x.fx ? `キルエフェクト: ${F.FX[x.fx]}` : ''; $('k-try').hidden = !x.fx;
  b.disabled = false; b.onclick = null; if (has) { b.textContent = eq ? '装備中' : '装備する'; b.disabled = eq; b.onclick = () => equip(sel); } else if (x.pass) { b.textContent = 'バトルパスを見る'; b.onclick = () => K.show('pass'); } else if (x.goal) { b.textContent = `あと${x.goal[1] - (K.me.st?.[x.goal[0]] || 0)}${F.GOALS[x.goal[0]][1]}`; b.disabled = true; } else sellBtn(b, x.id, x.price); $('k-why').textContent = has ? '' : x.pass ? why(x) + 'で手に入ります。' : x.goal ? `オンラインで合計${x.goal[1]}${F.GOALS[x.goal[0]][1]}すると、無料で手に入ります(今 ${K.me.st?.[x.goal[0]] || 0})。1分以上の試合を数えます。` : sellNote();
}
const sellNote = () => K.me.sell ? K.me.login ? (K.me.test ? '決済のテスト中です。実際の代金はかかりません。' : '') : '購入には「対戦」画面でのログインが必要です。' : '販売の準備中です。見た目は今から確かめられます。';
function sellBtn(b, id, price) { b.textContent = `${yen(price)} で購入`; b.disabled = !K.me.sell || !K.me.login; b.onclick = () => buy(id); $('k-legal').hidden = $('v-legal').hidden = !K.me.sell; }
function drawPass() {
  const P = F.PASS, xp = K.me.xp?.[P.season] || 0, t = F.tier(xp), pr = ALL || F.owns({ ...K.me, xp: { [P.season]: 1e9 } }, P.prem[1], K.me.test), b = $('v-buy'); $('v-name').textContent = P.name; $('v-tier').textContent = `${t} / ${P.tiers}段`; $('v-xp').textContent = t >= P.tiers ? 'すべて終わりました' : `次の段まで ${P.step - xp % P.step} XP`; $('b-xp').style.width = (t >= P.tiers ? 100 : xp % P.step / P.step * 100) + '%';
  const cell = (id, k, i) => { if (!id) return '<td></td>'; const x = F.by[id], g = i <= t && (k === 'free' || pr); return `<td><button class="kc r${x.rar}${g ? '' : ' no'}" data-id="${id}"><i style="${thumb(id)}"></i><span>${esc(x.name)}</span><small>${g ? '獲得済み' : F.SLOTS[x.slot]}</small></button></td>`; }, n = Array.from({ length: P.tiers }, (_, i) => i + 1);
  $('v-track').innerHTML = `<table><tr><th></th>${n.map(i => `<th class="${i <= t ? 'on' : ''}">${i}</th>`).join('')}</tr><tr><th>無料</th>${n.map(i => cell(P.free[i], 'free', i)).join('')}</tr><tr><th>有料</th>${n.map(i => cell(P.prem[i], 'prem', i)).join('')}</tr></table>`;
  for (const c of document.querySelectorAll('#v-track .kc')) c.onclick = () => { tab = F.by[c.dataset.id].slot; K.show('skin'); pick(c.dataset.id); };
  if (pr) { b.textContent = '有料パスを利用中'; b.disabled = true; } else sellBtn(b, P.id, P.price); $('v-why').textContent = pr ? K.me.prem?.[P.season] === 'g' ? 'リリース記念の有料パスを受け取りました。' : '' : sellNote(); $('v-gift').hidden = pr || !P.gift; $('v-gift').textContent = `リリース記念: オンラインで合計${P.gift}日遊ぶと、有料パスを無料でもらえます。今 ${Math.min(K.me.days || 0, P.gift)}日 / ${P.gift}日(1分以上の試合をした日。連続でなくても大丈夫です)`;
}
// 立体の表示。ゲーム本体と同じ描画の仕組みを使い、パネルの右の空いた所に出す
const vs = new THREE.Scene(), vc = new THREE.PerspectiveCamera(30, 1, .05, 60), stand = new THREE.Group(); vs.add(stand); vs.background = col(0x060b14); { const k = new THREE.DirectionalLight(0xfff2e0, 3.2), r = new THREE.DirectionalLight(0x6fc4ff, 2.6); k.position.set(2, 3, 4); r.position.set(-3, 2, -3); vs.add(k, r, new THREE.HemisphereLight(0x9fc4ff, 0x20242c, 1.1)); const f = new THREE.Mesh(new THREE.CircleGeometry(1.5, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x16202e, roughness: .35, metalness: .4 })); f.position.y = -1.12; const g = new THREE.Mesh(new THREE.TorusGeometry(1.5, .012, 8, 90).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x53e6ff })); g.position.y = -1.12; vs.add(f, g); K.floor = [f, g]; }
const gun = (id, m0) => { const s = F.by[id].slot, m = (m0 || models[GUN[s]]).clone(), x = F.by[id]; m.traverse(o => { if (!o.isMesh) return; if (o.material.name === 'glow' || o.material.type === 'MeshBasicMaterial') o.material = new THREE.MeshBasicMaterial({ color: col(x.g ?? { r: 0x6fe3ff, g: 0xffb347, l: 0x8dff7a }[s]).multiplyScalar(1.6) }); }); K.paint(m, x.rar ? id : '', true); return m; };
K.gunModel = gun;
async function pick(id) {
  sel = id; tab = F.by[id].slot; draw(); K.clear(); demo = 0; const x = F.by[id]; let m; $('k-load').hidden = false;
  try { m = x.slot === 's' ? (id === 's00' ? models.soldier : await load(id)) : x.slot === 'b' ? (id === 'b00' ? models.blade : await load(id)) : null; } catch { if (sel === id) $('k-load').textContent = 'モデルを読み込めませんでした。'; return; }
  if (sel !== id) return; $('k-load').hidden = true; stand.clear(); view = null; const g = new THREE.Group();
  if (x.slot === 's') { const q = m.clone(); q.traverse(o => { if (o.isMesh && o.material.name === 'glow') o.material = new THREE.MeshBasicMaterial({ color: col(0x6fe3ff).multiplyScalar(1.8) }); }); g.add(q); view = { d: 5.1, y: -.02 }; }
  else if (x.slot === 'b') { const q = m.clone(); q.children.filter(o => o.name === 'arm').forEach(o => q.remove(o)); q.traverse(o => { if (o.isMesh && (o.material.name === 'glow' || o.material.type === 'MeshBasicMaterial') && !o.material.vertexColors) o.material = new THREE.MeshBasicMaterial({ color: col(x.c ?? 0xff4fc4).lerp(col(0xffffff), .35).multiplyScalar(1.7) }); }); q.position.set(0, -.32, 0); q.scale.setScalar(1.15); g.add(q); g.rotation.z = -.32; view = { d: 2.5, y: 0 }; }
  else { const q = gun(id); q.position.z = .08; g.add(q); g.scale.setScalar(1.25); view = { d: 2.15, y: .02 }; } stand.add(g); view.g = g; turn = x.slot === 's' ? .45 : 1.57 + (x.slot === 'b' ? 0 : -.35);
}
K.pick = pick; K.stand = { vs, vc, stand };
function tryFx() { // 的の兵士を立てて、演出を1回見せる
  const x = F.by[sel]; if (!x.fx) return; K.clear(); stand.visible = false; const b = models.soldier.clone(); b.traverse(o => { if (o.isMesh) o.material = o.material.name === 'glow' ? new THREE.MeshBasicMaterial({ color: 0xff7a5a }) : o.material.clone(); }); b.rotation.y = .5; vs.add(b); demo = .55; K.demo = { b, fx: x.fx };
}
K.tryFx = tryFx;
K.render = (r, dt, env) => {
  vs.environment = env; K.floor.forEach(o => { o.visible = !!K.demo || F.by[sel].slot === 's'; }); const w = innerWidth, h = innerHeight, D = K.demo; if (D) { if (demo > 0 && (demo -= dt) <= 0) K.fx(vs, D.fx, V(0, 0, 0), D.b); else if (demo <= 0 && !live.length) { vs.remove(D.b); K.demo = null; stand.visible = true; } }
  if (!drag) turn += dt * .35; stand.rotation.y = turn; const v = D ? { d: 6.4, y: .1 } : view || { d: 5, y: 0 }, box = $('k-view').getBoundingClientRect(), cx = box.width ? box.left + box.width / 2 : w / 2, cy = box.height ? box.top + box.height / 2 : h / 2, z = v.d / zoom * Math.max(1, h / Math.max(200, box.height || h)) * Math.max(1, (box.height || h) * .62 / Math.max(120, box.width || w));
  vc.aspect = w / h; vc.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h); vc.position.set(0, v.y + z * .1, z); vc.lookAt(0, v.y, 0); vc.updateProjectionMatrix(); r.setRenderTarget(null); r.render(vs, vc);
};
{ const e = $('k-view'); e.onpointerdown = q => { drag = 1; e.setPointerCapture(q.pointerId); }; e.onpointermove = q => { if (drag) turn += q.movementX * .01; }; e.onpointerup = e.onpointercancel = () => { drag = 0; }; e.onwheel = q => { q.preventDefault(); zoom = Math.min(2.6, Math.max(.7, zoom * Math.exp(-q.deltaY * .001))); }; }
K.show = p => { K.clear(); if (K.demo) { vs.remove(K.demo.b); K.demo = null; stand.visible = true; } K.open = p; $('p-main').hidden = !!p; $('p-skin').hidden = p !== 'skin'; $('p-pass').hidden = p !== 'pass'; $('menu').classList.toggle('sk', p === 'skin'); say(''); if (!p) return; if (p === 'skin') pick(sel); else drawPass(); };
$('k-open').onclick = () => { K.load(); sel = K.me.eq.s; tab = 's'; K.show('skin'); }; $('v-open').onclick = () => { K.load(); K.show('pass'); }; $('k-back').onclick = () => { K.show(''); $('k-open').focus(); }; $('v-back').onclick = () => { K.show(''); $('v-open').focus(); }; $('k-try').onclick = tryFx;
for (const b of document.querySelectorAll('#k-tabs button')) b.onclick = () => { zoom = 1; pick(K.me.eq[b.value]); };
return K; };
