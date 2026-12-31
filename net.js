'use strict';
// 友達対戦の通信。すべて中継サーバー(server フォルダ)を通すので、参加者どうしに IP アドレスは伝わらない。
// 部屋を作った人が id 1 で、部屋の主(boss)として CPU の操作や時間の管理を受け持つ。抜けたときは、サーバーが次の人を選ぶ。
window.FPSNet = (() => {
  const SERVER = 'wss://space-fps.space-fps.workers.dev'; // 中継サーバーの場所
  const CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', base = () => window.FPS_SERVER || (/\.workers\.dev$/.test(location.hostname) ? 'wss://' + location.host : SERVER); // Cloudflare で開いたときは同じ場所につなぐ
  const N = { id: 0, boss: 1, host: false, code: '', open: false, info: null, handlers: {}, onrate() {}, onxp() {}, onclose() {}, onleave() {}, onboss() {}, onbot() {} };
  let ws = null, gen = 0, ev = [], fast = new Map(), last = 0, timer = 0, due = 0, ping = 0, heard = 0;
  const VER = '3'; // 通信の決まりの版。server/src/index.js と合わせる
  const deliver = m => { try { N.handlers[m.k]?.(m.d, m.f); } catch (e) { console.warn('受信データを処理できません', m.k, e); } };
  // 無料枠を長く使えるよう、細かい内容は少し待って1通にまとめる(出来事は最大 45ms、位置は 50ms)
  function flush() {
    clearTimeout(timer); timer = 0; if (!ev.length && !fast.size) return; const l = [...ev, ...fast.values()]; ev = []; fast.clear(); last = performance.now();
    if (ws?.readyState === 1) for (let i = 0; i < l.length; i += 60) ws.send(JSON.stringify(l.slice(i, i + 60)));
  }
  function later(gap) { const t = Math.max(performance.now(), last + gap); if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(flush, Math.max(0, t - performance.now())); }
  function queue(m, quick) { if (quick) { fast.set(m[3] || N.id, m); later(50); } else { ev.push(m); later(45); } }
  // k: 種類、d: 中身、to: 相手(0 は全員)、quick: 最新のものだけ届けばよい位置情報。100 以上の番号は、部屋の主が動かす CPU
  N.send = (k, d, to = 0, quick = false) => { if (!N.open && to >= 100) { N.onbot({ k, d, f: N.id, t: to }); return; } if (N.open) queue([k, d, to], quick); };
  N.as = (id, k, d, to = 0, quick = false) => { if (!N.host) return; const ref = N.open && (k === 'hit' || k === 'self'); /* 命中はサーバーが確かめてから届く */ if (!ref && (!to || to === N.boss)) deliver({ k, d, f: id }); if (N.open && (ref || to !== N.boss)) queue([k, d, to, id], quick); };
  N.offline = () => { N.leave(); N.id = N.boss = 1; N.host = true; }; // 1人用(通信なし)
  const WHY = { _none: 'その番号の部屋が見つかりません。番号と、部屋を作った人の画面が開いているかを確認してください。', _full: '部屋がいっぱいです(8人まで)。', _lock: '部屋の主が、新しい入室を止めています。', _old: 'ゲームが新しくなりました。ページを読み込み直してください。', _kick: '部屋の主によって、部屋から外されました。', _cheat: '通常ではありえない動きや命中が続いたため、対戦から外しました。回線が不安定なときに起きることもあります。' };
  const BAD = '対戦サーバーにつながりません。インターネット接続を確認してください。1日の無料枠を使い切ったときは、毎朝9時に元に戻ります。';
  function connect(code, make, tok) {
    if (!base()) return Promise.reject(new Error('友達対戦のサーバーを準備中です。1人で遊ぶ対戦は使えます。'));
    N.leave(); const g = ++gen;
    return new Promise((ok, ng) => {
      const s = ws = new WebSocket(`${base()}/room/${code}?v=${VER}${make ? '&new=1' : ''}${tok ? '&t=' + tok : ''}`), bad = (m, type) => { clearTimeout(t); if (g === gen) N.leave(); ng(Object.assign(new Error(m), { type })); }, t = setTimeout(() => bad(BAD), 12000);
      const gone = m => { if (g !== gen) return; if (N.open) { N.leave(); N.onclose(m); } else bad(BAD); };
      s.onmessage = e => {
        if (g !== gen) return; heard = performance.now(); if (e.data === 'pong') return; let l; try { l = JSON.parse(e.data); } catch { return; }
        for (const [k, d, f, to] of l) {
          if (k === '_id') { clearTimeout(t); N.id = d; N.boss = 1; N.host = d === 1; N.code = code; N.open = true; ping = setInterval(() => { if (performance.now() - heard > 45000) return gone('対戦サーバーとの接続が切れました。'); if (s.readyState === 1) s.send('ping'); }, 15000); ok(code); }
          else if (k === '_info') N.info = d; else if (k === '_rate') N.onrate(d); else if (k === '_xp') N.onxp(d); else if (k === '_left') N.onleave(d); else if (k === '_boss') { N.boss = d[0]; N.host = d[0] === N.id; N.onboss(d[0], !!d[1]); } else if (k[0] === '_' && N.open) return gone(WHY[k] || BAD); else if (k[0] === '_') return bad(WHY[k] || BAD, k);
          else if (N.host && to >= 100) N.onbot({ k, d, f, t: to }); else deliver({ k, d, f });
        }
      };
      s.onclose = s.onerror = () => gone('対戦サーバーとの接続が切れました。');
    });
  }
  N.create = async () => { for (let i = 0; ; i++) { const c = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => CH[x % CH.length]).join(''); try { return await connect(c, true); } catch (e) { if (e.type !== '_taken' || i > 3) throw e; } } };
  N.join = c => connect(c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), false);
  N.enter = (code, tok) => connect(code, false, tok); // 相手さがしで決まった部屋へ
  N.leave = () => { if (N.open) flush(); N.info = null; gen++; clearInterval(ping); clearTimeout(timer); timer = 0; ev = []; fast.clear(); N.open = false; N.id = 0; N.host = false; const s = ws; ws = null; if (s) { s.onclose = s.onerror = s.onmessage = null; try { s.close(1000); } catch {} } };
  // 相手さがし。画面を開いている間だけつなぎ、待っている人数を受け取る
  let key = ''; const okKey = /^[a-f0-9]{32}$/, newKey = () => { key = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('spacefps.key', key); } catch {} };
  const readKey = () => { let k = ''; try { k = localStorage.getItem('spacefps.key') || ''; } catch {} if (okKey.test(k)) key = k; else if (!key) newKey(); }; readKey(); // レートの持ち主を見分ける合言葉。ほかの人には見せない
  const L = N.lobby = { on: false, up: false, want: -1, ping: 0, retry: 0, ws: null, onnews() {} };
  const say = (op, d) => { if (L.ws?.readyState === 1) L.ws.send(JSON.stringify([op, d])); };
  L.open = () => {
    if (L.ws || !base()) return; L.on = true; clearTimeout(L.retry); let s; try { s = L.ws = new WebSocket(`${base()}/lobby?v=${VER}`); } catch { return; }
    s.onopen = () => { L.up = true; say(L.want >= 0 ? 'q' : 'me', { key, mode: L.want }); L.ping = setInterval(() => { if (s.readyState === 1) s.send('ping'); }, 15000); };
    s.onmessage = e => { if (e.data === 'pong' || L.ws !== s) return; let l; try { l = JSON.parse(e.data); } catch { return; } for (const [k, d] of l) { if (k === '_match' || k === '_bench' || k === '_dup' || k === '_old') L.want = -1; if (k === '_old') L.on = false; L.onnews(k, d); } };
    s.onclose = s.onerror = () => { if (L.ws !== s) return; clearInterval(L.ping); L.ws = null; L.up = false; L.onnews('_down'); if (L.on) L.retry = setTimeout(L.open, 6000); };
  };
  L.join = m => { L.want = m; if (L.up) say('q', { key, mode: m }); else L.open(); };
  L.top = hide => say('top', { key, hide }); // ランキングをもらう。hide は、自分を載せない設定を変えるときだけ
  L.cancel = () => { L.want = -1; say('x', 0); };
  L.close = () => { L.on = L.up = false; L.want = -1; clearTimeout(L.retry); clearInterval(L.ping); const s = L.ws; L.ws = null; if (s) { s.onclose = s.onerror = s.onmessage = null; try { s.close(1000); } catch {} } };
  // ログイン。公開ページで開いたときだけ使える。結果は別ウィンドウが localStorage に書き、storage の知らせで受け取る
  const A = N.auth = { list: [], me: { on: false }, onchange() {} }, home = location.protocol === 'https:' || !!window.FPS_AUTH;
  const post = async (op, d, keepalive = false) => { const r = await fetch('/auth/' + op, { method: 'POST', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ...d }) }); if (!r.ok) throw new Error(op + ' ' + r.status); return r.json(); };
  N.shop = async (op, d) => { const r = await fetch('/shop/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, ...d }) }); if (!r.ok) throw new Error(op + ' ' + r.status); return r.json(); };
  N.look = () => { if (N.open) queue(['look', key, 0]); }; // 自分の装備をサーバーに読み直してもらう
  const again = () => { if (L.up && L.want < 0) say('me', { key, mode: -1 }); }; // レートの表示を取り直す
  A.load = async name => { if (!home) return; try { if (!A.list.length) { const l = await (await fetch('/auth/list')).json(); A.list = Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; } if (!A.list.length) return; A.me = localStorage.getItem('spacefps.login')?.startsWith('ok') ? await post('me', { name }) : { on: false }; /* 一度もログインしていないブラウザーでは聞かず、無料枠を使わない */ } catch { return; } A.onchange(''); };
  A.login = async p => { // 先に空の窓を開く(押した直後でないと、ブラウザーに止められる)
    dispatchEvent(new Event('fps-popup')); const w = window.open('about:blank', 'fps-login', 'popup,width=520,height=720'); try { const { url } = await post('start', { p, pop: !!w }); if (w) w.location.href = url; else { try { sessionStorage.setItem('fps-back', 1); } catch {} location.href = url; } A.onchange('開いた画面でログインしてください。'); } catch { w?.close(); A.onchange('ログインの準備ができませんでした。少し待ってから、もう一度押してください。'); }
  };
  A.conf = conf => post('conf', { conf }, true); // 設定をアカウントに残す。中身を渡さなければ、残してある設定をもらう
  A.end = async op => { try { await post(op); } catch { A.onchange('通信できませんでした。もう一度押してください。'); return; } newKey(); try { localStorage.removeItem('spacefps.login'); } catch {} A.me = { on: false }; again(); A.onchange(op === 'erase' ? 'アカウント、レート、スキンを削除しました。' : 'ログアウトしました。'); };
  addEventListener('storage', async e => { if (e.key !== 'spacefps.login' || !e.newValue) return; readKey(); if (e.newValue.startsWith('no')) { A.onchange('ログインしませんでした。'); return; } await A.load(); again(); A.onchange('ログインしました。', true); });
  addEventListener('pagehide', () => { L.close(); N.leave(); });
  return N;
})();
