// ログイン(Google、Discord、Apple)。受け取るのは、各社がつけた利用者の番号だけ。名前、メールアドレス、画像は保存しない。
// 各社の設定(番号と秘密の値)は Cloudflare の Secret に入れる。入れていない会社のボタンは出ない。
const enc = new TextEncoder(), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const rand = n => b64(crypto.getRandomValues(new Uint8Array(n))), KEY = /^[a-f0-9]{32}$/;
const claims = t => JSON.parse(new TextDecoder().decode(unb64(String(t).split('.')[1])));
// 会社から直接 HTTPS で受け取った証明書なので、発行元・宛先・期限だけ確かめる
const subOf = (t, iss, aud) => { const c = claims(t); if (!iss.includes(c.iss) || c.aud !== aud || !(c.exp * 1000 > Date.now()) || typeof c.sub !== 'string') throw new Error('id_token'); return c.sub; };

async function appleSecret(env) { // Apple だけは、秘密かぎで署名した短い証明書を毎回作る
  const now = Math.floor(Date.now() / 1000), h = b64(enc.encode(JSON.stringify({ alg: 'ES256', kid: env.APPLE_KEY_ID }))), p = b64(enc.encode(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_ID })));
  const k = await crypto.subtle.importKey('pkcs8', unb64(env.APPLE_KEY.replace(/-----[^-]+-----|\\n|\s/g, '')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `${h}.${p}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(`${h}.${p}`)))}`;
}
const P = {
  google: { need: ['GOOGLE_ID', 'GOOGLE_SECRET'], id: e => e.GOOGLE_ID, secret: e => e.GOOGLE_SECRET, auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', more: { scope: 'openid profile', prompt: 'select_account' }, pkce: true, sub: (t, e) => subOf(t.id_token, ['https://accounts.google.com', 'accounts.google.com'], e.GOOGLE_ID) },
  discord: { need: ['DISCORD_ID', 'DISCORD_SECRET'], id: e => e.DISCORD_ID, secret: e => e.DISCORD_SECRET, auth: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', more: { scope: 'identify' }, pkce: true,
    sub: async t => { const r = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: 'Bearer ' + t.access_token, 'User-Agent': 'DiscordBot (https://space-fps.space-fps.workers.dev, 1)' } }); if (!r.ok) throw new Error('discord ' + r.status); return (await r.json()).id; } },
  apple: { need: ['APPLE_ID', 'APPLE_TEAM_ID', 'APPLE_KEY_ID', 'APPLE_KEY'], id: e => e.APPLE_ID, secret: appleSecret, auth: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token', more: { response_mode: 'query' }, sub: (t, e) => subOf(t.id_token, ['https://appleid.apple.com'], e.APPLE_ID) },
};
const has = (env, p) => Object.hasOwn(P, p) && P[p].need.every(k => env[k]);
const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h } });
const COOKIE = '__Host-fps_login', cookie = (v, age) => `${COOKIE}=${v}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
// 結果の画面。別ウィンドウなら合言葉を保存して閉じ、同じ画面ならゲームへ戻る。ゲーム側は保存されたことに気づいて読み直す
function done(msg, key, pop) {
  const n = rand(12), set = key ? `localStorage.setItem('spacefps.key',${JSON.stringify(key)});` : '';
  return new Response(`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ログイン</title><style nonce="${n}">body{background:#04060c;color:#dff9ff;font:18px/1.8 sans-serif;display:grid;place-items:center;min-height:90vh;text-align:center}a{color:#53e6ff}</style><div><p>${msg}</p><p><a id="b" href="/">ゲームに戻る</a></p></div><script nonce="${n}">let h='/';try{if(localStorage.getItem('spacefps.home')==='1')b.href=h='/play';${set}localStorage.setItem('spacefps.login',${JSON.stringify(key ? 'ok' : 'no')}+Date.now())}catch(e){}${pop ? 'window.close()' : key ? 'location.replace(h)' : ''}</script></html>`,
    { status: key ? 200 : 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${n}'; script-src 'nonce-${n}'; frame-ancestors 'none'; base-uri 'none'`, 'Set-Cookie': cookie('', 0) } });
}

// Cloudflare に入れた名前の大文字・小文字の違いと、SECLET のつづりを直して読む
const tidy = env => { const o = {}; for (const k in env) if (typeof env[k] === 'string') { const n = k.trim().toUpperCase().replace(/SECLET$/, 'SECRET'), v = env[k].trim(); if (v && (k === n || !o[n])) o[n] = v; } return o; };

export async function auth(req, raw, u, lobby) { // lobby(op, 中身): レートを持つ Lobby に頼む
  const env = tidy(raw);
  const op = u.pathname.slice(6), back = p => `${u.origin}/auth/cb/${p}`;
  if (op === 'list' && req.method === 'GET') return json(Object.keys(P).filter(p => has(env, p)));
  const m = /^cb\/([a-z]+)$/.exec(op), ip = req.headers.get('CF-Connecting-IP') || 'none', slow = async () => (!!raw.AUTH_LIMIT && !(await raw.AUTH_LIMIT.limit({ key: ip })).success) || await lobby('slow', { ip }); /* 前者はおおまかだが軽く、後者は正確 */ // 同じ所からのログインの操作は1分に10回まで。数えるだけで、IPアドレスは保存しない
  if (m && req.method === 'GET') {
    if (await slow()) return done('ログインの回数が多すぎます。1分ほど待ってから、もう一度試してください。', '', false);
    let c = null; try { const v = (req.headers.get('Cookie') || '').split(/;\s*/).find(x => x.startsWith(COOKIE + '=')); c = JSON.parse(new TextDecoder().decode(unb64(v.slice(COOKIE.length + 1)))); } catch (e) { /* 期限切れなど */ }
    const p = m[1], q = u.searchParams, pop = !!(c && c.pop); if (!c || !has(env, p) || c.p !== p || !c.st || q.get('state') !== c.st) return done('ログインの受付時間が過ぎました。ゲームに戻って、もう一度押してください。', '', false);
    if (!q.get('code')) return done('ログインをやめました。', '', pop);
    try {
      const b = new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: back(p), client_id: P[p].id(env), client_secret: await P[p].secret(env) }); if (P[p].pkce) b.set('code_verifier', c.ver);
      const r = await fetch(P[p].token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: b.toString() }); if (!r.ok) { const w = await r.json().catch(() => ({})); throw new Error(`token ${r.status} ${/^[a-z_]{1,40}$/.test(w.error) ? w.error : ''}`.trim()); }
      const sub = await P[p].sub(await r.json(), env); if (typeof sub !== 'string' || !sub || sub.length > 255) throw new Error('sub');
      const d = await lobby('login', { p, sub, key: c.key }); if (!KEY.test(d.key)) throw new Error('login'); return done('ログインしました。', d.key, pop);
    } catch (e) { const w = String(e.message).slice(0, 60); console.log('login', p, w); return done(`ログインできませんでした。少し待ってから、もう一度試してください。<br><small>理由: ${/^(token \d+( [a-z_]+)?|id_token|sub|login)$/.test(w) ? w : 'other'}</small>`, '', false); /* 失敗のときは窓を閉じず、理由を見せる */ }
  }
  if (req.method !== 'POST' || req.headers.get('Origin') !== u.origin) return json({ error: 'forbidden' }, 403); // ほかのサイトからは操作させない
  const t = await req.text(); let d; try { d = t.length < (op === 'conf' ? 5000 : 600) && JSON.parse(t); } catch (e) { d = null; } if (!d || !KEY.test(d.key)) return json({ error: 'bad' }, 400);
  if (op !== 'me' && op !== 'conf' && await slow()) return json({ error: 'slow' }, 429);
  if (op === 'start') {
    if (!has(env, d.p)) return json({ error: 'off' }, 404); const w = P[d.p], st = rand(24), ver = rand(48), q = new URLSearchParams({ response_type: 'code', client_id: w.id(env), redirect_uri: back(d.p), state: st, ...w.more });
    if (w.pkce) { q.set('code_challenge', b64(await crypto.subtle.digest('SHA-256', enc.encode(ver)))); q.set('code_challenge_method', 'S256'); }
    return json({ url: `${w.auth}?${q}` }, 200, { 'Set-Cookie': cookie(b64(enc.encode(JSON.stringify({ p: d.p, st, ver, key: d.key, pop: !!d.pop }))), 600) });
  }
  if (op === 'me') return json(await lobby('who', { key: d.key, name: typeof d.name === 'string' ? d.name.slice(0, 12) : undefined }));
  if (op === 'conf') return json(await lobby('conf', { key: d.key, conf: typeof d.conf === 'string' ? d.conf : undefined }));
  if (op === 'logout' || op === 'erase') return json(await lobby(op, { key: d.key }));
  return json({ error: 'none' }, 404);
}
