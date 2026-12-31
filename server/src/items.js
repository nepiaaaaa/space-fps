// スキンの一覧。ゲームとサーバーの両方で使う(publish.py が server/src/items.js にも写す)。値段は税込の円
// slot: s 兵士、r ライフル、g ショットガン、l ランチャー、b ブレード / rar: 0 最初から、1 レア、2 エピック、3 レジェンド / fx: 倒したときの演出
globalThis.FPSItems = (() => {
  const PRICE = [0, 120, 240, 240], PASS = { id: 'pass1', season: 1, name: 'バトルパス シーズン1', price: 950, step: 800, tiers: 30, cap: 4000, gift: 3 }; // step: 1段に必要なXP、cap: 1日にもらえるXPの上限、gift: リリース記念。この日数だけ遊ぶと有料パスを無料でもらえる(0 でやめる)
  const FX = { hole: 'ブラックホール', ice: '氷結', fire: '業火', volt: '落雷', saku: '桜吹雪', conf: '紙ふぶき', pix: 'ピクセル分解', gold: '黄金化', nova: '超新星', bub: '泡', crys: '結晶化', soul: '魂' };
  const items = [{ id: 's00', slot: 's', name: '宇宙飛行士', rar: 0 }, { id: 'r00', slot: 'r', name: '標準', rar: 0 }, { id: 'g00', slot: 'g', name: '標準', rar: 0 }, { id: 'l00', slot: 'l', name: '標準', rar: 0 }, { id: 'b00', slot: 'b', name: 'プラズマブレード', rar: 0 }];
  // 兵士 30体(blender/skins.py)
  '船外作業員1 月面探査員1 救助隊員1 特殊部隊1 突撃兵2 狙撃兵2 影の忍び3 電光の乗り手2 人造人間3 真鍮の潜水士2 ブリキのロボット2 ロケット隊員2 カマキリ2 深海の使者3 結晶の番人3 重装甲兵1 軽装スカウト1 巡回ロボット1 異星の戦士2 赤備えの武者3 白銀の騎士2 黄金のファラオ3 宇宙海賊2 死神3 カボチャ頭2 雪だるま1 恐竜2 うさぎ2 ペスト医師2 太陽王3'
    .split(' ').forEach((x, i) => items.push({ id: 's' + String(i + 1).padStart(2, '0'), slot: 's', name: x.slice(0, -1), rar: +x.slice(-1) }));
  // 近接武器 20本(blender/blades.py)。名前 レア度 光の色 演出
  `夜叉刀 3 ff3045 saku|解体ナタ 1 ff8a1e pix|三日月 2 ffd257 soul|チェーンソー 2 ff5a1e fire|聖騎士の剣 2 6fc4ff nova|双牙 1 b45cff volt|炎の波刃 2 ff6a1e fire|氷柱 2 8fe8ff ice|溶岩刃 3 ff4a10 fire|水晶刃 3 c86bff crys|竜の骨 2 9dff57 soul|戦斧 1 ffb347 gold|死神の鎌 3 4dff8a soul|光の槍 2 fff08a volt|回路刃 2 38ff9c pix|天使の羽 3 ffe9b0 nova|ネオン管 2 ff4fd8 conf|巨大スパナ 1 5fd0ff pix|冷凍マグロ 2 5fe3ff bub|銀河剣 3 9a7bff hole`
    .split('|').forEach((x, i) => { const [name, rar, c, fx] = x.split(' '); items.push({ id: 'b' + String(i + 1).padStart(2, '0'), slot: 'b', name, rar: +rar, c: parseInt(c, 16), fx }); });
  // 銃 20種ずつ。名前 レア度 模様 色a 色b 色c 光の色 金属感 ざらつき 細かさ 演出。模様は skins.js の PAT の番号
  const gun = (slot, t) => t.trim().split('\n').forEach((x, i) => { const [name, rar, p, a, b, c, g, m, r, k, fx] = x.trim().split(/\s+/), h = v => parseInt(v, 16); items.push({ id: slot + String(i + 1).padStart(2, '0'), slot, name, rar: +rar, p: +p, a: h(a), b: h(b), c: h(c), g: h(g), m: +m, r: +r, k: +k, fx }); });
  gun('r', `月面迷彩 1 1 8a8d92 55595f c9ccd0 9fe8ff .1 .7 1 pix
    砂嵐 1 1 b08a55 7a5a34 d8bd88 ffc060 .1 .75 1 fire
    深緑の森 1 12 2f4a2a 1d2c1a 5e7a3a 9dff57 .1 .7 1 soul
    赤い警告 1 2 c01a1a 161616 e8e0d8 ff4a3a .2 .4 1 volt
    蜂の巣 2 3 f0a010 1a1408 ffd860 ffc030 .3 .35 1 pix
    青海波 2 5 123a7a e8eef5 c9a24a 6fc4ff .1 .4 1 bub
    桜 2 16 f6d3dc 3a1a28 f07aa0 ff8fc0 .1 .4 1 saku
    虎 2 2 e07a10 120c08 ffe0b0 ffb347 .1 .5 1.6 fire
    大理石 2 6 e9e6e0 9a948c c9a24a ffe9b0 .1 .15 1 gold
    電子回路 2 4 06281a 0b4a30 d08a40 38ff9c .3 .4 1 pix
    氷河 2 15 9fd8f0 2f6f9a eafaff 8fe8ff .2 .12 1 ice
    紫電 2 9 150a2a 2a1050 7a30d0 c86bff .4 .3 1 volt
    黄金 3 6 f0b030 b87a18 fff0b0 ffd257 1 .16 1 gold
    銀河 3 7 05040f 2a1460 b050d0 9a7bff .3 .2 1 hole
    溶岩 3 8 120806 30100a ff4a08 ff6a1e .1 .8 1 fire
    竜の鱗 3 17 0c4a3a 04160f 40d090 4dffb0 .6 .25 1 crys
    ネオンの街 3 4 0a0614 1a0a30 ff3fb0 30e8ff .5 .25 1.3 conf
    深海 3 14 021420 06405a 30c0d0 40ffe0 .3 .2 1 bub
    赤い水晶 3 15 500414 c01838 ff90a0 ff3050 .4 .08 1 crys
    超新星 3 7 1a0604 8a2408 ffc060 fff0b0 .3 .2 1.2 nova`);
  gun('g', `工事現場 1 2 f0b010 141414 f0f0f0 ffb347 .1 .55 1 pix
    雪原 1 12 e4e8ec a8b0b8 6a727a c0f0ff .05 .7 1 ice
    古びた鉄 1 13 5a5048 8a4a22 2a2624 ff8a3a .6 .8 1 fire
    群青 1 10 14306a 0a1838 4a78d0 6fa8ff .3 .4 1 volt
    麻の葉 2 10 7a1020 e0c890 c9a24a ff6a5a .1 .45 .8 saku
    豹 2 11 d8a050 2a1408 8a4a18 ffc060 .1 .6 1 soul
    毒沼 2 14 1a3008 4a7a10 b0f030 a8ff30 .1 .3 1 bub
    水玉 2 11 f04a7a f8f0e8 40c0d0 ff90c0 .05 .35 .7 conf
    焼けた鋼 2 6 3a3a48 8a4a90 e0a040 ffb060 1 .22 1 fire
    白磁 2 5 f4f2ec 2a5aa0 c9a24a 9fd0ff .05 .1 1 ice
    雷雲 2 9 1a1e28 3a4254 8a98b0 fff08a .3 .4 1 volt
    黒曜石 2 15 0a0a10 1e1e2c 5a4a80 a080ff .3 .06 1 crys
    赤鬼 3 8 2a0404 8a0a0a ffb020 ff3020 .2 .4 1 fire
    銀翼 3 17 b8c0cc 5a6474 f0f6ff b0e0ff 1 .15 1 nova
    墓場の霧 3 14 0a1210 203a30 90ffc0 50ffa0 .1 .6 1.2 soul
    お菓子 3 2 fff0f4 ff8ab0 80e0e0 ffb0e0 .05 .2 1.2 conf
    夜桜 3 16 0a0818 2a1440 ff80b0 ff70c0 .3 .25 1 saku
    真空 3 7 020206 08081a 5060ff 7080ff .5 .12 .8 hole
    純金の唐草 3 5 1a1208 f0b030 fff0b0 ffd257 1 .2 .8 gold
    氷竜 3 17 0a3050 60c0f0 e0ffff 80f0ff .5 .12 1.1 ice`);
  gun('l', `配管工 1 13 6a7078 a05a28 2a2a2a ffb347 .7 .6 1 pix
    砂漠戦 1 12 c0a070 8a6a40 5a4428 ffd080 .1 .75 1.2 fire
    海兵 1 1 2a4a6a 16283a 5a8aaa 6fd0ff .1 .65 1.2 bub
    警戒色 1 2 101010 f0d010 f0d010 fff03a .1 .5 .8 volt
    西瓜 2 2 1a6a24 0a2a10 90d060 ff5a5a .05 .3 1.4 conf
    ロケット花火 2 11 b01020 f0d060 2040a0 ffd040 .1 .35 1 conf
    蜘蛛の巣 2 3 0a0a0e d8d8e0 8a1020 ff4050 .2 .4 .6 soul
    珊瑚礁 2 14 e05a50 f0a080 30b0a0 60ffd8 .1 .4 .9 bub
    北極光 2 9 061420 0a3040 30d090 60ffb0 .2 .25 .8 ice
    真鍮 2 6 b07a30 6a4418 f0d090 ffc870 1 .28 1 gold
    紫水晶 2 15 3a1060 8a40d0 e0b0ff c080ff .3 .08 .8 crys
    墨絵 2 6 f0ece0 1a1a1a a02020 ff6050 .0 .7 .7 saku
    火山 3 8 0a0606 200a06 ff6a08 ff8020 .1 .9 .8 fire
    彗星 3 7 040a18 104070 b0f0ff 80e8ff .3 .18 .9 nova
    龍神 3 17 7a0a14 1a0204 f0c040 ffd060 .7 .2 .8 gold
    電脳核 3 4 040810 081830 30a0ff 40d0ff .6 .2 1 pix
    重力炉 3 3 08040f 1a0830 a040ff b060ff .6 .2 .9 hole
    嵐の目 3 9 0a1018 1a3048 a0e0ff c0f8ff .4 .2 1.1 volt
    冥界 3 14 080408 300a30 ff40a0 ff50c0 .2 .4 1 soul
    白夜 3 15 f0f4ff a0b0d8 ffd890 fff0c0 .3 .06 .7 nova`);
  // バトルパス。段: [無料でもらえるもの, 有料でもらえるもの]。ここに出るものは単品では売らない
  PASS.free = { 3: 'r01', 8: 's16', 13: 'g02', 18: 'b06', 23: 'l03', 28: 's18' };
  PASS.prem = { 1: 's08', 2: 'r05', 4: 'g05', 6: 'l05', 8: 'b17', 10: 's27', 12: 'r08', 14: 'g08', 16: 'l06', 18: 'b14', 20: 's07', 22: 'r17', 24: 'g16', 26: 'l16', 28: 'b16', 30: 's30' };
  const by = Object.assign(Object.create(null), Object.fromEntries(items.map(x => [x.id, x]))); for (const k of ['free', 'prem']) for (const [t, id] of Object.entries(PASS[k])) { by[id].pass = [k, +t]; if (k === 'free') delete by[id].fx; }
  // 無料で取れるもの。slot ごとに1つ。[数えるもの, 必要な数]。m 試合、w 勝利、k 撃破(サーバーが数えたもの)
  const GOAL = { s04: ['m', 3], b02: ['m', 10], r04: ['k', 30], g03: ['w', 3], l04: ['k', 100] }, GOALS = { m: ['試合する', '試合'], w: ['勝つ', '勝'], k: ['撃破する', '撃破'] };
  for (const id in GOAL) { by[id].goal = GOAL[id]; delete by[id].fx; }
  for (const x of items) x.price = x.pass || x.goal ? 0 : PRICE[x.rar];
  const tier = xp => Math.min(PASS.tiers, Math.floor((xp || 0) / PASS.step));
  // 持ち物の判定。inv: サーバーに保存した { own, xp, prem, st }。t は決済のテスト中に得たもので、本番のかぎに替えると使えなくなる
  const owns = (inv, id, test) => { const x = by[id], ok = s => s && (s !== 't' || test); if (!x) return false; if (!x.rar || ok(inv.own?.[id])) return true; if (x.goal) return (inv.st?.[x.goal[0]] || 0) >= x.goal[1]; return !!x.pass && x.pass[1] <= tier(inv.xp?.[PASS.season]) && (x.pass[0] === 'free' || !!ok(inv.prem?.[PASS.season])); };
  // /play は、Xなどで広めるためのページ。true の間は、価格や購入を出さず、バトルパスのスキンだけを並べ、来た人全員に有料の段も配る。
  // false にして公開すると、同じURLのまま販売のある版になる。レート、名前、スキン、バトルパスの進みは / と共通なので、そのまま残る
  const PLAY_FREE = true;
  return { PLAY_FREE, items, by, FX, PASS, PRICE, GOALS, SLOTS: { s: '兵士', r: 'ライフル', g: 'ショットガン', l: 'ランチャー', b: 'ブレード' }, RAR: ['標準', 'レア', 'エピック', 'レジェンド'], tier, owns };
})();
