// 持ち物、装備、購入。支払いは Stripe の画面で行い、カードの情報はここには届かない。
// STRIPE_KEY、STRIPE_HOOK、SELLER(販売者の表示)が Cloudflare にそろうまで、購入はできない
import './items.js';
const F = globalThis.FPSItems, enc = new TextEncoder(), KEY = /^[a-f0-9]{32}$/;
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export const selling = env => !!(env.STRIPE_KEY && env.STRIPE_HOOK && env.SELLER), testing = env => /^[sr]k_test_/.test(env.STRIPE_KEY || '');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function page(title, body, script = '') {
  const n = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))));
  return new Response(`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title} - 宇宙FPS</title><style nonce="${n}">body{max-width:720px;margin:0 auto;padding:32px 20px;background:#04060c;color:#dff9ff;font:17px/1.9 "Yu Gothic UI",Meiryo,sans-serif}h1{font-size:26px}a{color:#53e6ff}th{text-align:left;vertical-align:top;padding:8px 20px 8px 0;white-space:nowrap;font-weight:400;color:#53e6ff}td{padding:8px 0}</style><h1>${title}</h1>${body}<p><a href="/">ゲームに戻る</a></p>${script && `<script nonce="${n}">${script}</script>`}</html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${n}'; script-src 'nonce-${n}'; frame-ancestors 'none'; base-uri 'none'` } });
}
async function signed(head, body, secret) { // Stripe からの知らせが本物か確かめる(5分より古いものは断る)
  const l = String(head || '').split(',').map(x => x.split('=')), t = l.find(x => x[0] === 't')?.[1]; if (!t || !(Math.abs(Date.now() / 1000 - t) < 300)) return false;
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [n, v] of l) if (n === 'v1' && /^[a-f0-9]{64}$/.test(v || '') && await crypto.subtle.verify('HMAC', k, Uint8Array.from(v.match(/../g), x => parseInt(x, 16)), enc.encode(`${t}.${body}`))) return true;
  return false;
}
export async function shop(req, env, u, lobby) {
  const op = u.pathname.slice(6), flags = { sell: selling(env), test: testing(env) };
  if (op === 'legal' && req.method === 'GET') { // 販売者の名前などは公開の場所に置かず、Cloudflare の SELLER に「項目: 内容」を改行か | で区切って入れる
    if (!env.SELLER) return page('特定商取引法に基づく表記', '<p>販売の準備中です。</p>'); const row = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
    return page('特定商取引法に基づく表記', '<table>' + env.SELLER.split(/\r?\n|\|/).filter(x => x.trim()).map(x => { const i = x.search(/[::]/); return i < 0 ? row('', esc(x)) : row(esc(x.slice(0, i).trim()), esc(x.slice(i + 1).trim())); }).join('') +
      row('販売価格', `スキン ${[...new Set(F.PRICE.slice(1))].map(p => p + '円').join('、')}、${esc(F.PASS.name)} ${F.PASS.price}円(いずれも税込)`) + row('追加の費用', '通信にかかる費用は、お客様のご負担です。') + row('支払い方法', 'クレジットカード(Stripe の画面で支払います)') + row('支払い時期', '購入の手続きをしたときに確定します。') + row('引き渡し時期', '支払いの確認後、すぐにゲーム内で使えます。') + row('返品・交換', 'デジタル商品のため、お客様の都合による返品と交換はできません。購入したものが使えないときは、上の連絡先へお知らせください。確認のうえ、修正または返金します。') + row('動作環境', 'パソコンの Google Chrome または Microsoft Edge の最新版、キーボードとマウス') + '</table>');
  }
  if (op === 'done' && req.method === 'GET') return page('お支払い', '<p>手続きが終わりました。この画面は閉じて大丈夫です。</p>', "try{localStorage.setItem('spacefps.shop','ok'+Date.now())}catch(e){}setTimeout(function(){window.close()},1500)");
  if (req.method !== 'POST') return json({ error: 'none' }, 404); const body = await req.text(); if (body.length > (op === 'hook' ? 200000 : 600)) return json({ error: 'big' }, 413);
  if (op === 'hook') {
    if (!flags.sell || !(await signed(req.headers.get('Stripe-Signature'), body, env.STRIPE_HOOK))) return json({ error: 'sign' }, 400); let e; try { e = JSON.parse(body); } catch (x) { return json({ error: 'bad' }, 400); } const o = e.data?.object || {}; if (!!e.livemode === flags.test) return json({ ok: false });
    if ((e.type === 'checkout.session.completed' || e.type === 'checkout.session.async_payment_succeeded') && o.payment_status === 'paid') await lobby('paid', { order: o.metadata?.order || '', pi: o.payment_intent || '', sum: o.amount_total, cur: o.currency });
    if (e.type === 'charge.refunded' && o.refunded) await lobby('refund', { pi: o.payment_intent || '' }); return json({ ok: true });
  }
  if (req.headers.get('Origin') !== u.origin) return json({ error: 'forbidden' }, 403); let d; try { d = JSON.parse(body); } catch (e) { d = null; } if (!d || !KEY.test(d.key)) return json({ error: 'bad' }, 400);
  const id = typeof d.id === 'string' ? d.id : '';
  if (op === 'me' || op === 'equip') { const r = await lobby(op === 'me' ? 'inv' : 'equip', { key: d.key, id, test: flags.test, play: d.play === 1 }); return r.error ? json(r, 400) : json({ ...r, ...flags }); }
  if (op === 'buy') {
    if (!flags.sell) return json({ error: 'off' }, 404); const x = F.PASS.id === id ? F.PASS : F.by[id]; if (!x || !x.price) return json({ error: 'item' }, 400);
    const r = await lobby('order', { key: d.key, id, price: x.price, test: flags.test }); if (r.error) return json(r, 400);
    const q = new URLSearchParams({ mode: 'payment', locale: 'ja', 'payment_method_types[0]': 'card', 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'jpy', 'line_items[0][price_data][unit_amount]': String(x.price), 'line_items[0][price_data][product_data][name]': `宇宙FPS ${x.slot ? F.SLOTS[x.slot] + '「' + x.name + '」' : x.name}`, 'metadata[order]': r.order, success_url: u.origin + '/shop/done', cancel_url: u.origin + '/' });
    const s = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + env.STRIPE_KEY, 'Content-Type': 'application/x-www-form-urlencoded' }, body: q.toString() }); if (!s.ok) { console.log('stripe', s.status); return json({ error: 'pay' }, 502); }
    const url = (await s.json()).url; return /^https:\/\/checkout\.stripe\.com\//.test(url) ? json({ url }) : json({ error: 'pay' }, 502);
  }
  return json({ error: 'none' }, 404);
}
