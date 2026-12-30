'use strict';
// 友達対戦の通信。すべて中継サーバー(server フォルダ)を通すので、参加者どうしに IP アドレスは伝わらない。
// 部屋を作った人が id 1 で、CPU の操作や得点の管理を受け持つ。
window.FPSNet = (() => {
  const SERVER = 'wss://space-fps.space-fps.workers.dev'; // 中継サーバーの場所
  const CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', base = () => window.FPS_SERVER || (/\.workers\.dev$/.test(location.hostname) ? 'wss://' + location.host : SERVER); // Cloudflare で開いたときは同じ場所につなぐ
  const N = { id: 0, host: false, code: '', open: false, handlers: {}, onclose() {}, onleave() {}, onbot() {} };
  let ws = null, gen = 0, ev = [], fast = new Map(), last = 0, timer = 0, due = 0, ping = 0, heard = 0;
  const VER = '2'; // 通信の決まりの版。server/src/index.js と合わせる
  const deliver = m => { try { N.handlers[m.k]?.(m.d, m.f); } catch (e) { console.warn('受信データを処理できません', m.k, e); } };
  // 無料枠を長く使えるよう、細かい内容は少し待って1通にまとめる(出来事は最大 33ms、位置は 50ms)
  function flush() {
    clearTimeout(timer); timer = 0; if (!ev.length && !fast.size) return; const l = [...ev, ...fast.values()]; ev = []; fast.clear(); last = performance.now();
    if (ws?.readyState === 1) for (let i = 0; i < l.length; i += 60) ws.send(JSON.stringify(l.slice(i, i + 60)));
  }
  function later(gap) { const t = Math.max(performance.now(), last + gap); if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(flush, Math.max(0, t - performance.now())); }
  function queue(m, quick) { if (quick) { fast.set(m[3] || N.id, m); later(50); } else { ev.push(m); later(33); } }
  // k: 種類、d: 中身、to: 相手(0 は全員)、quick: 最新のものだけ届けばよい位置情報。100 以上の番号は、部屋の主が動かす CPU
  N.send = (k, d, to = 0, quick = false) => { if (!N.open && to >= 100) { N.onbot({ k, d, f: N.id, t: to }); return; } if (N.open) queue([k, d, to], quick); };
  N.as = (id, k, d, to = 0, quick = false) => { if (!N.host) return; const ref = N.open && (k === 'hit' || k === 'self'); /* 命中はサーバーが確かめてから届く */ if (!ref && (!to || to === 1)) deliver({ k, d, f: id }); if (N.open && (ref || to !== 1)) queue([k, d, to, id], quick); };
  N.offline = () => { N.leave(); N.id = 1; N.host = true; }; // 1人用(通信なし)
  const WHY = { _none: 'その番号の部屋が見つかりません。番号と、部屋を作った人の画面が開いているかを確認してください。', _full: '部屋がいっぱいです(8人まで)。', _lock: '部屋の主が、新しい入室を止めています。', _old: 'ゲームが新しくなりました。ページを読み込み直してください。', _kick: '部屋の主によって、部屋から外されました。', _cheat: '通常ではありえない動きや命中が続いたため、対戦から外しました。回線が不安定なときに起きることもあります。' };
  const BAD = '対戦サーバーにつながりません。インターネット接続を確認してください。1日の無料枠を使い切ったときは、毎朝9時に元に戻ります。';
  function connect(code, make) {
    if (!base()) return Promise.reject(new Error('友達対戦のサーバーを準備中です。1人で遊ぶ対戦は使えます。'));
    N.leave(); const g = ++gen;
    return new Promise((ok, ng) => {
      const s = ws = new WebSocket(`${base()}/room/${code}?v=${VER}${make ? '&new=1' : ''}`), bad = (m, type) => { clearTimeout(t); if (g === gen) N.leave(); ng(Object.assign(new Error(m), { type })); }, t = setTimeout(() => bad(BAD), 12000);
      const gone = m => { if (g !== gen) return; if (N.open) { N.leave(); N.onclose(m); } else bad(BAD); };
      s.onmessage = e => {
        if (g !== gen) return; heard = performance.now(); if (e.data === 'pong') return; let l; try { l = JSON.parse(e.data); } catch { return; }
        for (const [k, d, f, to] of l) {
          if (k === '_id') { clearTimeout(t); N.id = d; N.host = d === 1; N.code = code; N.open = true; ping = setInterval(() => { if (performance.now() - heard > 45000) return gone('対戦サーバーとの接続が切れました。'); if (s.readyState === 1) s.send('ping'); }, 15000); ok(code); }
          else if (k === '_left') N.onleave(d); else if (k === '_host') return gone('部屋を作った人との接続が切れました。'); else if (k[0] === '_' && N.open) return gone(WHY[k] || BAD); else if (k[0] === '_') return bad(WHY[k] || BAD, k);
          else if (N.host && to >= 100) N.onbot({ k, d, f, t: to }); else deliver({ k, d, f });
        }
      };
      s.onclose = s.onerror = () => gone('対戦サーバーとの接続が切れました。');
    });
  }
  N.create = async () => { for (let i = 0; ; i++) { const c = Array.from(crypto.getRandomValues(new Uint8Array(6)), x => CH[x % CH.length]).join(''); try { return await connect(c, true); } catch (e) { if (e.type !== '_taken' || i > 3) throw e; } } };
  N.join = c => connect(c.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6), false);
  N.leave = () => { if (N.open) flush(); gen++; clearInterval(ping); clearTimeout(timer); timer = 0; ev = []; fast.clear(); N.open = false; N.id = 0; N.host = false; const s = ws; ws = null; if (s) { s.onclose = s.onerror = s.onmessage = null; try { s.close(1000); } catch {} } };
  addEventListener('pagehide', () => N.leave());
  return N;
})();
