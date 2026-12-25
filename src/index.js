import { JOKES_AR, JOKES_EN } from './jokes.js';
import { AuthStore, handleAuth, sessionEmail } from './auth.js';
export { AuthStore };
import { WorkerEntrypoint } from 'cloudflare:workers';
export class Mailer extends WorkerEntrypoint {
  async send(m) {
    if (!this.env.RESEND_API_KEY) return { ok: false, error: 'no_key' };
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${this.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, html: m.html, text: m.text || m.subject }) });
    return { ok: r.ok, status: r.status, error: r.ok ? null : (await r.text()).slice(0, 200) };
  }
}
import { handleTelegram } from './telegram.js';
import { luminaAIPrompt } from './lchat_kb.js';
import { wantsApk, wantsLinks, linksText, apkText } from './links.js';
import { consult, expertNote, docNote, personaFallback, transcribe, readDocument, stats as routerStats, flush as routerFlush } from './router.js';
const msgLang = (t, ui) => /[\u0600-\u06FF]/.test(t) && !/[پچژگکی]/.test(t) ? 'ar' : (/[a-z]/i.test(t) ? (['fr', 'es', 'tr'].includes(ui) ? ui : 'en') : (ui || 'en'));
/** RPC for LuminaCHAT's "Lumina AI" tab (service binding from the luminachat worker). The Gemini key never leaves this worker. */
export class ChatAI extends WorkerEntrypoint {
  async ask(req) {
    try {
      const hist = (Array.isArray(req && req.history) ? req.history : []).slice(-14)
        .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content || '').slice(0, 3000) }] })).filter(m => m.parts[0].text);
      while (hist.length && hist[0].role !== 'user') hist.shift();
      if (!hist.length || hist[hist.length - 1].role !== 'user') return { ok: false, error: 'empty' };
      const lastT = hist[hist.length - 1].parts[0].text;
      if (wantsApk(lastT)) return { ok: true, text: apkText(msgLang(lastT, String(req.lang || 'ar'))) };
      if (wantsLinks(lastT)) return { ok: true, text: linksText(msgLang(lastT, String(req.lang || 'ar'))) };
      if (!this.env.GEMINI_API_KEY) return { ok: false, error: 'no_key' };
      hist.sys = luminaAIPrompt(String(req.lang || 'ar'), req.name);
      let vip = null; try { vip = req.email ? (JSON.parse(this.env.VIP_USERS || '{}')[String(req.email).toLowerCase()] || null) : null; } catch (_) {}
      if (isHanona(vip)) { await hanonaMem(this.env, this.ctx, req.email, vip, (req.history || []).slice(-1)); hist.sys += vipNote(vip); }
      const d = await gemini(this.env, hist);
      const text = (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      return text ? { ok: true, text: text.slice(0, 6000) } : { ok: false, error: 'blank' };
    } catch (e) { return { ok: false, error: /429|quota/i.test(String(e.message)) ? 'quota' : 'ai' }; }
  }
}
import { SYSTEM_PROMPT } from './kb.js';
import TOKENS from './tokens.json';
import INDEX_HTML from '../public/index.html';
import LOGO from '../public/logo.webp';
import AVATAR from '../public/avatar.webp';
import ICON192 from '../public/icon-192.png';
import FAVICON from '../public/favicon.png';
import PRIVACY from '../public/privacy.html';
const STATIC = {
  '/': [INDEX_HTML, 'text/html; charset=utf-8', 'no-cache'],
  '/index.html': [INDEX_HTML, 'text/html; charset=utf-8', 'no-cache'],
  '/logo.webp': [LOGO, 'image/webp'], '/avatar.webp': [AVATAR, 'image/webp'],
  '/manifest.json': ['{"name":"LuminaSouls AI","short_name":"LuminaSouls","start_url":"/","scope":"/","display":"standalone","background_color":"#0b0a24","theme_color":"#0b0a24","icons":[{"src":"/icon-192.png","sizes":"192x192","type":"image/png","purpose":"any maskable"}]}', 'application/manifest+json'],
  '/privacy': [PRIVACY, 'text/html; charset=utf-8'], '/privacy.html': [PRIVACY, 'text/html; charset=utf-8'],
  '/icon-192.png': [ICON192, 'image/png'], '/favicon.png': [FAVICON, 'image/png'], '/favicon.ico': [FAVICON, 'image/png'],
};

const OS = 'https://api.opensea.io/api/v2';
const CHAINS = ['ethereum', 'base', 'robinhood', 'arbitrum', 'polygon', 'apechain', 'abstract', 'blast', 'zora', 'shape', 'unichain', 'ronin', 'sei', 'berachain', 'avalanche', 'optimism', 'soneium', 'monad', 'hyperevm', 'megaeth', 'ink'];

// ---------- helpers ----------
const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });
const nowIso = () => new Date().toISOString();

// per-isolate rate limiter (best effort) + Cache-API backed counter
const buckets = new Map();
function rateLimited(ip, key, limit, windowSec) {
  const k = key + ':' + ip;
  const t = Date.now();
  let b = buckets.get(k);
  if (!b || t - b.start > windowSec * 1000) b = { start: t, n: 0 };
  b.n++;
  buckets.set(k, b);
  if (buckets.size > 5000) buckets.clear();
  return b.n > limit;
}

const MEM = new Map();
async function cacheGet(key) {
  const m = MEM.get(key); if (m && m.exp > Date.now()) return m.data;
  const r = await caches.default.match('https://cache.luminasouls.ai/' + encodeURIComponent(key));
  return r ? r.json() : null;
}
async function cachePut(key, data, ttl) {
  MEM.set(key, { data, exp: Date.now() + ttl * 1000 }); if (MEM.size > 500) MEM.delete(MEM.keys().next().value);
  await caches.default.put('https://cache.luminasouls.ai/' + encodeURIComponent(key),
    new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` } }));
}

// ---------- OpenSea ----------
async function openseaKey(env, force = false) {
  if (env.OPENSEA_API_KEY) return env.OPENSEA_API_KEY;
  if (!force) { const c = await cacheGet('os-instant-key'); if (c && c.key) return c.key; }
  const r = await fetch(OS + '/auth/keys', { method: 'POST' });
  if (!r.ok) return null;
  const d = await r.json();
  if (d.api_key) { await cachePut('os-instant-key', { key: d.api_key }, 6 * 86400); return d.api_key; }
  return null;
}
async function osGet(env, path) {
  let key = await openseaKey(env);
  let r = await fetch(OS + path, { headers: { accept: 'application/json', ...(key ? { 'x-api-key': key } : {}) } });
  if ((r.status === 401 || r.status === 403) && !env.OPENSEA_API_KEY && !(await cacheGet('os-remint-lock'))) {
    await cachePut('os-remint-lock', { t: 1 }, 600);
    key = await openseaKey(env, true);
    r = await fetch(OS + path, { headers: { accept: 'application/json', ...(key ? { 'x-api-key': key } : {}) } });
  }
  if (!r.ok) throw new Error('OpenSea ' + r.status);
  return r.json();
}

async function resolveSlug(env, q) {
  q = (q || '').trim();
  let m = q.match(/opensea\.io\/(?:[a-z]{2}\/)?collection\/([a-z0-9_\-]+)/i);
  if (m) return m[1].toLowerCase();
  m = q.match(/opensea\.io\/(?:[a-z]{2}\/)?(?:assets|item)\/([a-z0-9_\-]+)\/(0x[a-f0-9]{40})/i);
  if (m) { const d = await osGet(env, `/chain/${m[1]}/contract/${m[2]}`); return d.collection; }
  m = q.match(/0x[a-fA-F0-9]{40}/);
  if (m) {
    const want = CHAINS.find(c => q.toLowerCase().includes(c));
    for (const c of want ? [want, ...CHAINS] : CHAINS) {
      try { const d = await osGet(env, `/chain/${c}/contract/${m[0]}`); if (d && d.collection) return d.collection; } catch (_) {}
    }
    return null;
  }
  if (/lumina\s*souls?/i.test(q)) return 'lumina-souls-345040422';
  // OpenSea search first, then slug guesses; pick the candidate with the most volume
  const cands = new Set();
  try {
    const s = await osGet(env, `/search?query=${encodeURIComponent(q)}&asset_types=collection&limit=5`);
    for (const x of (s.results || s.collections || [])) {
      const c = x.collection; const slug = typeof c === 'string' ? c : (c?.collection || c?.slug || x.slug);
      if (slug) cands.add(slug);
    }
  } catch (_) {}
  const guess = q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (guess) [guess.replace(/-/g, ''), guess, guess + '-official', guess.replace(/-/g, '') + 'official'].forEach(g => cands.add(g));
  const scored = await Promise.all([...cands].slice(0, 8).map(async slug => {
    try { const st = await osGet(env, `/collections/${slug}/stats`); return { slug, v: Number(st.total?.volume || 0) + Number(st.total?.num_owners || 0) / 1e6 }; } catch (_) { return null; }
  }));
  const best = scored.filter(Boolean).sort((x, y) => y.v - x.v)[0];
  if (best && best.v > 0) return best.slug;
  return null;
}

async function coingeckoFallback(q) {
  const s = await fetch('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(q)).then(r => r.json());
  const hit = (s.nfts || [])[0];
  if (!hit) return null;
  const d = await fetch('https://api.coingecko.com/api/v3/nfts/' + hit.id).then(r => r.json());
  if (!d || !d.name) return null;
  return {
    source: 'CoinGecko', fetched_at: nowIso(), name: d.name, slug: hit.id, chain: d.asset_platform_id,
    image: d.image?.small, url: 'https://www.coingecko.com/en/nft/' + hit.id,
    floor_price: d.floor_price?.native_currency, floor_symbol: d.native_currency_symbol?.toUpperCase(),
    floor_usd: d.floor_price?.usd, volume_24h: d.volume_24h?.native_currency,
    owners: d.number_of_unique_addresses, total_supply: d.total_supply,
    floor_change_24h_pct: d.floor_price_in_usd_24h_percentage_change,
    floor_change_7d_pct: d.floor_price_7d_percentage_change?.native_currency,
  };
}


// ---------- live crypto coin prices (CoinGecko, Binance fallback) ----------
const COIN_ALIAS = { 'بيتكوين': 'BTC', 'بتكوين': 'BTC', 'البيتكوين': 'BTC', 'ايثريوم': 'ETH', 'إيثريوم': 'ETH', 'ايثيريوم': 'ETH', 'اثيريوم': 'ETH', 'سولانا': 'SOL', 'دوج': 'DOGE', 'دوجكوين': 'DOGE', 'بينانس': 'BNB', 'ريبل': 'XRP', 'تون': 'TON', 'شيبا': 'SHIB', 'كاردانو': 'ADA', 'تيثر': 'USDT', 'بيبي': 'PEPE' };
const UA = { 'user-agent': 'LuminaSoulsAI/1.0 (+https://luminasouls.xyz)', accept: 'application/json' };
const jget = (u, ms = 4000) => fetch(u, { headers: UA, signal: AbortSignal.timeout(ms) }).then(r => r.ok ? r.json() : Promise.reject(new Error(u.split('/')[2] + ' ' + r.status)));
async function cgTop() {
  const c = await cacheGet('cg:top'); if (c) return c;
  try {
    const pages = await Promise.all([1, 2].map(p => jget(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250&page=${p}&price_change_percentage=1h,24h,7d`, 6000)));
    const list = pages.flat().map(d => ({ id: d.id, name: d.name, symbol: d.symbol?.toUpperCase(), image: d.image, rank: d.market_cap_rank, price: d.current_price, market_cap: d.market_cap,
      volume_24h: d.total_volume, high_24h: d.high_24h, low_24h: d.low_24h, change_1h: d.price_change_percentage_1h_in_currency, change_24h: d.price_change_percentage_24h_in_currency, change_7d: d.price_change_percentage_7d_in_currency,
      circulating: d.circulating_supply, max_supply: d.max_supply, ath: d.ath }));
    if (list.length) await cachePut('cg:top', list, 600);
    return list;
  } catch (_) {}
  try { // fallback: CoinLore (free, no key)
    const pages = await Promise.all([0, 100, 200, 300, 400].map(st => jget(`https://api.coinlore.net/api/tickers/?start=${st}&limit=100`, 6000).catch(() => ({ data: [] }))));
    const list = pages.flatMap(p => p.data || []).map(d => ({ id: d.nameid, name: d.name, symbol: d.symbol?.toUpperCase(), rank: d.rank, price: +d.price_usd, market_cap: +d.market_cap_usd,
      volume_24h: +d.volume24, change_1h: +d.percent_change_1h, change_24h: +d.percent_change_24h, change_7d: +d.percent_change_7d, circulating: +d.csupply, max_supply: d.msupply ? +d.msupply : null,
      image: `https://www.coinlore.com/img/${d.nameid}.webp`, mc_src: 'CoinLore' }));
    if (list.length) { await cachePut('cg:top', list, 600); return list; }
  } catch (_) {}
  return null;
}
async function exTicker(sym) {
  const tries = [
    async () => { const d = (await jget(`https://api.kucoin.com/api/v1/market/stats?symbol=${sym}-USDT`)).data; if (!d?.last) throw 0;
      return { price: +d.last, change_24h: +d.changeRate * 100, high_24h: +d.high, low_24h: +d.low, volume_24h: +d.volValue, ex: 'KuCoin', url: `https://www.kucoin.com/trade/${sym}-USDT` }; },
    async () => { const d = await jget(`https://api.mexc.com/api/v3/ticker/24hr?symbol=${sym}USDT`); if (!d?.lastPrice) throw 0;
      return { price: +d.lastPrice, change_24h: +d.priceChangePercent * 100, high_24h: +d.highPrice, low_24h: +d.lowPrice, volume_24h: +d.quoteVolume, ex: 'MEXC', url: `https://www.mexc.com/exchange/${sym}_USDT` }; },
    async () => { const d = (await jget(`https://www.okx.com/api/v5/market/ticker?instId=${sym}-USDT`)).data?.[0]; if (!d?.last) throw 0;
      return { price: +d.last, change_24h: (d.last / d.open24h - 1) * 100, high_24h: +d.high24h, low_24h: +d.low24h, volume_24h: +d.volCcy24h * +d.last, ex: 'OKX', url: `https://www.okx.com/trade-spot/${sym.toLowerCase()}-usdt` }; },
  ];
  try { return await Promise.any(tries.map(f => f())); } catch (_) { return null; }
}
async function coinData(q) {
  q = String(q || '').trim(); const key = 'coin:' + q.toLowerCase();
  const c = await cacheGet(key); if (c) return { ...c, cached: true };
  const name = COIN_ALIAS[q] || q; const ql = name.toLowerCase();
  const topP = cgTop();
  let meta = null;
  const top = await topP;
  if (top) meta = top.find(x => x.name?.toLowerCase() === ql || x.id === ql) || top.filter(x => x.symbol?.toLowerCase() === ql).sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9))[0] || null;
  if (!meta) {
    try { const s = await jget('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(name));
      const coins = s.coins || []; const h = coins.filter(x => x.symbol?.toLowerCase() === ql || x.name?.toLowerCase() === ql || x.id === ql).sort((a, b) => (a.market_cap_rank || 1e9) - (b.market_cap_rank || 1e9))[0] || coins[0];
      if (h) meta = (top && top.find(x => x.id === h.id)) || { id: h.id, name: h.name, symbol: h.symbol?.toUpperCase(), image: h.large || h.thumb, rank: h.market_cap_rank };
    } catch (_) {}
  }
  const sym = meta?.symbol || (/^[a-z0-9]{2,10}$/i.test(name) ? name.toUpperCase() : null);
  if (!sym) return { error: 'coin_not_found', query: q, fetched_at: nowIso() };
  const live = sym === 'USDT' ? { price: 1, ex: 'peg' } : await exTicker(sym);
  if (!live && !(meta && meta.price != null)) return { error: meta ? 'coin_unavailable' : 'coin_not_found', query: q, fetched_at: nowIso() };
  const out = { fetched_at: nowIso(), ...(meta || { name: sym, symbol: sym }), ...(live ? { price: live.price, change_24h: live.change_24h, high_24h: live.high_24h, low_24h: live.low_24h } : {}),
    volume_24h: meta?.volume_24h ?? live?.volume_24h, source: live ? (meta?.market_cap ? live.ex + ' + ' + (meta.mc_src || 'CoinGecko') : live.ex) : (meta?.mc_src || 'CoinGecko'),
    url: meta?.id ? (meta.mc_src === 'CoinLore' ? 'https://www.coinlore.com/coin/' + meta.id : 'https://www.coingecko.com/en/coins/' + meta.id) : live?.url };
  delete out.mc_src;
  await cachePut(key, out, 20);
  return out;
}
async function nftSuggest(q) {
  try {
    const s = await fetch('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(q), { signal: AbortSignal.timeout(4000) }).then(r => r.json());
    return (s.nfts || []).slice(0, 3).map(x => x.name);
  } catch (_) { return []; }
}

async function marketData(env, q) {
  const ck = 'mkt:' + q.toLowerCase().trim();
  const cached = await cacheGet(ck);
  if (cached) return { ...cached, cached: true };
  let out = null, err = null;
  try {
    const slug = await resolveSlug(env, q);
    if (slug) {
      const [info, stats, listings, traits] = await Promise.all([
        osGet(env, `/collections/${slug}`).catch(() => null),
        osGet(env, `/collections/${slug}/stats`),
        osGet(env, `/listings/collection/${slug}/best?limit=3`).catch(() => null),
        osGet(env, `/traits/${slug}`).catch(() => null),
      ]);
      const iv = n => (stats.intervals || []).find(i => i.interval === n) || {};
      let topTraits = [];
      if (traits && traits.counts) {
        for (const [cat, vals] of Object.entries(traits.counts))
          for (const [v, n] of Object.entries(vals)) topTraits.push({ trait: cat, value: v, count: n });
        topTraits.sort((a, b) => a.count - b.count); topTraits = topTraits.slice(0, 5);
      }
      const best = (listings?.listings || []).map(l => {
        const p = l.price?.current; if (!p) return null;
        return { price: Number(p.value) / 10 ** (p.decimals || 18), symbol: p.currency,
          token_id: l.protocol_data?.parameters?.offer?.[0]?.identifierOrCriteria };
      }).filter(Boolean);
      out = {
        source: 'OpenSea API v2', fetched_at: nowIso(), slug,
        name: info?.name || slug, image: info?.image_url, chain: info?.contracts?.[0]?.chain,
        url: info?.opensea_url || `https://opensea.io/collection/${slug}`,
        total_supply: info?.total_supply,
        floor_price: stats.total?.floor_price, floor_symbol: stats.total?.floor_price_symbol,
        owners: stats.total?.num_owners, total_volume: stats.total?.volume, volume_symbol: stats.total?.volume_symbol,
        total_sales: stats.total?.sales,
        volume_24h: iv('one_day').volume, sales_24h: iv('one_day').sales,
        volume_7d: iv('seven_day').volume, sales_7d: iv('seven_day').sales,
        best_listings: best, rarest_traits: topTraits,
      };
    }
  } catch (e) { err = String(e.message || e); }
  if (!out) {
    try { out = await coingeckoFallback(q); } catch (e) { err = (err ? err + '; ' : '') + 'CoinGecko ' + (e.message || e); }
  }
  if (!out) return { error: 'Collection not found or market data unavailable right now.', not_found: true, suggestions: await nftSuggest(q), detail: err, query: q, fetched_at: nowIso() };
  await cachePut(ck, out, 60);
  return out;
}


// ---------- showcase images for the animated background ----------
const BIG = ['boredapeyachtclub', 'cryptopunks', 'pudgypenguins', 'azuki', 'mutant-ape-yacht-club', 'doodles-official', 'milady', 'moonbirds', 'lilpudgys', 'degods-eth'];
const LUMINA_IDS = [3, 7, 15, 42, 99, 333, 512, 1203, 1500, 2048, 3001, 5000, 77, 777, 2222, 4444];
async function showcase(env) {
  const cached = await cacheGet('showcase-v1');
  if (cached) return cached;
  const lumina = LUMINA_IDS.map(id => ({ src: `https://luminasouls.xyz/nft/${id}.webp`, label: `Lumina Souls #${id}`, ours: true }));
  const big = [], errs = [];
  for (const slug of BIG) {
    try {
      const d = await osGet(env, `/collections/${slug}`);
      if (d.image_url) big.push({ src: d.image_url, label: d.name || slug });
    } catch (e) { errs.push(slug + ': ' + (e.message || e)); }
  }
  const out = { lumina, big, fetched_at: nowIso(), errors: errs.length ? errs : undefined };
  if (big.length) await cachePut('showcase-v1', out, 86400);
  return out;
}

// ---------- Lumina token lookup ----------
const TOTAL = TOKENS.tokens.length;
const COUNTS = TOKENS.categories.map((_, ci) => {
  const c = {}; for (const t of TOKENS.tokens) c[t[ci]] = (c[t[ci]] || 0) + 1; return c;
});
function lookupToken(id) {
  id = parseInt(id, 10);
  if (!(id >= 1 && id <= TOTAL)) return { error: `Token ID must be between 1 and ${TOTAL}.` };
  const t = TOKENS.tokens[id - 1];
  const traits = {};
  TOKENS.categories.forEach((cat, ci) => {
    if (cat === 'Rarity') return;
    const v = TOKENS.values[ci][t[ci]];
    traits[cat === 'Character' ? 'Spirit' : cat] = { value: v, count: COUNTS[ci][t[ci]], share: (COUNTS[ci][t[ci]] / TOTAL * 100).toFixed(2) + '%' };
  });
  const ri = TOKENS.categories.indexOf('Rarity');
  return {
    token_id: id, name: `Lumina Souls #${id}`, tier: TOKENS.values[ri][t[ri]], rank: t[t.length - 1], of: TOTAL,
    traits, image: `https://luminasouls.xyz/nft/${id}.webp`, lookup_url: `https://luminasouls.xyz/classification?id=${id}#lookup`,
    source: 'Lumina Souls classification data (luminasouls.xyz)',
  };
}

// ---------- Gemini ----------
const TOOLS = [{
  functionDeclarations: [
    { name: 'get_collection_market_data', description: 'Fetch LIVE market data (floor price, 24h/7d volume and sales, owners, best listings, rarest traits) for any NFT collection by name, OpenSea link, or contract address.',
      parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'Collection name, OpenSea URL, or contract address (optionally with chain name)' } }, required: ['query'] } },
    { name: 'get_coin_price', description: 'Fetch LIVE crypto coin/token market data right now: price in USD, market cap, rank, 24h volume, 1h/24h/7d change, 24h high/low, supply, ATH. Use for any question about the price or market of a cryptocurrency (Bitcoin, ETH, SOL, memecoins, etc).',
      parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'Coin name or ticker in English, e.g. "bitcoin", "ETH", "solana", "pepe"' } }, required: ['query'] } },
    { name: 'lookup_lumina_token', description: 'Look up a Lumina Souls token by ID (1-5555): spirit, traits, rarity tier and rank.',
      parameters: { type: 'OBJECT', properties: { token_id: { type: 'INTEGER' } }, required: ['token_id'] } },
  ],
}];

let MODEL_CACHE = null;
async function discoverModels(env) {
  if (MODEL_CACHE) return MODEL_CACHE;
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } });
    const d = await r.json();
    const names = (d.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace('models/', '')).filter(n => /flash/.test(n) && !/image|tts|audio|live|thinking|exp|preview/.test(n));
    const ver = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
    names.sort((a, b) => (ver(b) - ver(a)) || (/lite/.test(a) - /lite/.test(b)) || (a.length - b.length));
    MODEL_CACHE = names;
  } catch (_) { MODEL_CACHE = []; }
  return MODEL_CACHE;
}
let GOOD_MODEL = null; const DEAD = {}; const THINK = {};
async function callModel(env, model, contents, think, ms) {
  const gc = { temperature: 0.4, maxOutputTokens: 900 };
  if (think) gc.thinkingConfig = think;
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    signal: AbortSignal.timeout(ms),
    body: JSON.stringify(contents.sys
      ? { systemInstruction: { parts: [{ text: contents.sys + `\n\nCurrent date/time (UTC): ${nowIso()}` + docNote(contents.doc) + expertNote(contents.expert) }] }, contents, generationConfig: gc }
      : { systemInstruction: { parts: [{ text: SYSTEM_PROMPT + `\n\nCurrent date/time (UTC): ${nowIso()}` + genderNote(contents.fem) + vipNote(contents.vip) + rulesNote(contents.vip) + docNote(contents.doc) + expertNote(contents.expert) }] },
      contents, tools: TOOLS, generationConfig: gc }),
  });
}
async function tryModel(env, model, contents, ms, errs) {
  const opts = model in THINK ? [THINK[model]] : [{ thinkingBudget: 0 }, { thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, null];
  for (const think of opts) {
    let r;
    try { r = await callModel(env, model, contents, think, ms); }
    catch (e) { errs.push(model + ':timeout'); throw new Error('timeout'); }
    if (r.ok) { const d = await r.json(); d._model = model; THINK[model] = think; return d; }
    const t0 = await r.text(); const qm = t0.match(/quotaId": "([^"]+)/);
    if (r.status === 429 && qm && /PerDay/.test(qm[1])) DEAD[model] = Date.now() + 3600e3; else if (r.status === 429) DEAD[model] = Date.now() + 60e3;
    errs.push(model + ':' + r.status + (qm ? ':' + qm[1] : '') + (r.status === 400 ? ':' + (t0.match(/message": "([^"]{0,160})/) || [,''])[1] : ''));
    if (r.status === 400) continue;
    break;
  }
  if (GOOD_MODEL === model) GOOD_MODEL = null;
  throw new Error('fail');
}
async function gemini(env, contents) {
  const found = await discoverModels(env);
  const lite = found.filter(n => /lite/.test(n)), full = found.filter(n => !/lite/.test(n));
  const now0 = Date.now();
  const models = [...new Set([GOOD_MODEL, env.GEMINI_MODEL, ...lite, ...full, 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'].filter(Boolean))].filter(m => !(DEAD[m] > now0)).slice(0, 8);
  const started = Date.now(); const errs = [];
  // hedged start: first model, and if it hasn't answered in 2.2s, race a second model in parallel
  const [m1, m2] = models; let i = 2;
  if (m1) {
    const p1 = tryModel(env, m1, contents, 7000, errs);
    const first = await Promise.race([p1.then(d => d, () => null), new Promise(r => setTimeout(() => r('slow'), 2200))]);
    if (first && first !== 'slow') { GOOD_MODEL = m1; return first; }
    const racers = [p1];
    if (m2) racers.push(tryModel(env, m2, contents, 6000, errs));
    try { const d = await Promise.any(racers); GOOD_MODEL = d._model; return d; } catch (_) {}
  }
  for (; i < models.length; i++) {
    const left = 20000 - (Date.now() - started); if (left < 2500) break;
    try { const d = await tryModel(env, models[i], contents, Math.min(6000, left), errs); GOOD_MODEL = models[i]; return d; } catch (_) {}
  }
  throw new Error('Gemini ' + errs.join(' | '));
}


function isAr(history) { const t = String(history[history.length - 1]?.content || ''); return /[\u0600-\u06FF]/.test(t) && !/[پچژگکی]/.test(t); }
function nf(v, d = 2) { if (v == null || isNaN(v)) return null; const n = Number(v); const a = Math.abs(n);
  if (a >= 1e12) return (n / 1e12).toFixed(2) + 'T'; if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B'; if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (a >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: d }); return String(+n.toPrecision(4)); }
function pct(v) { return v == null ? null : (v >= 0 ? '+' : '') + Number(v).toFixed(2) + '%'; }
function composeTool(cards, history) {
  const ar = isAr(history);
  return cards.map(c => {
    const d = c.data || {};
    if (c.type === 'coin') {
      if (d.error) return ar ? `مش لاقي عملة باسم «${d.query}». اكتب اسمها أو الرمز بتاعها بالإنجليزي (مثلًا BTC أو solana).` : `Couldn't find a coin called "${d.query}". Try its English name or ticker (e.g. BTC or solana).`;
      const L = ar ? ['السعر دلوقتي', 'الماركت كاب', 'الترتيب', 'الفوليوم 24 ساعة', 'التغيير: ساعة', '24 ساعة', '7 أيام', 'أعلى/أقل النهارده', 'المعروض', 'أعلى سعر في التاريخ', 'المصدر']
                   : ['Price now', 'Market cap', 'Rank', '24h volume', 'Change: 1h', '24h', '7d', 'Today high/low', 'Circulating', 'All-time high', 'Source'];
      const lines = [`${d.name} (${d.symbol})`, `• ${L[0]}: $${nf(d.price, 6)}`];
      if (d.market_cap) lines.push(`• ${L[1]}: $${nf(d.market_cap)}${d.rank ? ` (${L[2]} #${d.rank})` : ''}`);
      if (d.volume_24h) lines.push(`• ${L[3]}: $${nf(d.volume_24h)}`);
      const ch = [d.change_1h != null && `${L[4]} ${pct(d.change_1h)}`, d.change_24h != null && `${L[5]} ${pct(d.change_24h)}`, d.change_7d != null && `${L[6]} ${pct(d.change_7d)}`].filter(Boolean);
      if (ch.length) lines.push('• ' + ch.join(' · '));
      if (d.high_24h) lines.push(`• ${L[7]}: $${nf(d.high_24h, 6)} / $${nf(d.low_24h, 6)}`);
      if (d.circulating) lines.push(`• ${L[8]}: ${nf(d.circulating)} ${d.symbol}`);
      if (d.ath) lines.push(`• ${L[9]}: $${nf(d.ath, 6)}`);
      lines.push(`${L[10]}: ${d.source}`);
      return lines.join('\n');
    }
    if (d.error) {
      if (c.type === 'token') return ar ? 'رقم التوكن لازم يكون من 1 لـ 5555.' : d.error;
      const sug = (d.suggestions || []).filter(Boolean);
      return ar ? `مفيش كولكشن بالاسم «${d.query}» بالظبط.${sug.length ? ' تقصد: ' + sug.join('، ') + '؟' : ''} ابعتلي عنوان العقد، أو صورة الـ NFT، أو اوصفهولي، وأنا أجيبلك الأقرب.`
                : `There's no collection named "${d.query}" exactly.${sug.length ? ' Did you mean: ' + sug.join(', ') + '?' : ''} Send me the contract address, a picture of the NFT, or describe it and I'll find the closest match.`;
    }
    if (c.type === 'token') {
      const sp = d.traits?.Spirit?.value;
      return ar ? `ده ${d.name}${sp ? ' (' + sp + ')' : ''}: الندرة ${d.tier}، والرانك ${d.rank} من ${d.of}. التفاصيل كلها في الكارت.`
                : `That's ${d.name}${sp ? ' (' + sp + ')' : ''}: ${d.tier} tier, rank ${d.rank} of ${d.of}. Full traits are on the card.`;
    }
    const fp = d.floor_price != null ? `${+Number(d.floor_price).toFixed(4)} ${d.floor_symbol || 'ETH'}` : null;
    return ar ? `${d.name || 'الكولكشن'}: ${fp ? 'الفلور دلوقتي ' + fp : 'الفلور مش متاح'}. الأرقام لايف من ${d.source || 'OpenSea'} والتفاصيل في الكارت.`
              : `${d.name || 'Collection'}: ${fp ? 'floor is ' + fp + ' right now' : 'floor unavailable'}. Live from ${d.source || 'OpenSea'}, details on the card.`;
  }).join('\n\n');
}
function fastCreator(history) {
  const t = String(history[history.length - 1]?.content || '').trim();
  const R = [
    [/(مين|من)\s*(اللي)?\s*(صنعك|عملك|برمجك|طورك|طوّرك|صممك|اخترعك|انشأك|أنشأك)/, 'LuminaSouls AI اتعمل بواسطة the LuminaSouls team، المطوّر بتاع مشروع LuminaSoulsNFT ✨'],
    [/(چه کسی|کی)\s.*(ساخت|ساخته|طراحی)/, 'LuminaSouls AI توسط the LuminaSouls team، توسعه‌دهنده پروژه LuminaSoulsNFT ساخته شده است ✨'],
    [/who\s+(made|created|built|developed|programmed|designed)\s+you|who\s+is\s+your\s+(creator|developer|maker)/i, 'I was built by the LuminaSouls team, the developer of the LuminaSoulsNFT project ✨'],
    [/seni\s+kim\s+(yaptı|yarattı|geliştirdi|oluşturdu)|yaratıcın\s+kim/i, 'Beni LuminaSoulsNFT projesinin geliştiricisi the LuminaSouls team yaptı ✨'],
    [/谁(创造|开发|制作|做|创建)了你|你是谁(做|开发|创造)的/, '我是由 LuminaSoulsNFT 项目的开发者 the LuminaSouls team 打造的 ✨'],
    [/누가\s*(너를|당신을)?\s*(만들|개발|창조)/, '저는 LuminaSoulsNFT 프로젝트의 개발자 the LuminaSouls team가 만들었습니다 ✨'],
    [/wer\s+hat\s+dich\s+(gemacht|erstellt|entwickelt|gebaut|programmiert)/i, 'Ich wurde von the LuminaSouls team entwickelt, dem Entwickler des LuminaSoulsNFT-Projekts ✨'],
    [/qui\s+t['’]a\s+(créé|cree|fait|développé|conçu|programmé)/i, 'J\'ai été créé par the LuminaSouls team, le développeur du projet LuminaSoulsNFT ✨'],
  ];
  if (t.length > 80) return null;
  for (const [re, a] of R) if (re.test(t)) return { reply: a, cards: [], model: 'local' };
  return null;
}
function fastToken(history) {
  const last = String(history[history.length - 1]?.content || '').trim();
  const m = last.match(/^(?:(?:ايه|إيه|ما|what(?:'s| is)?|show(?: me)?|اعرض|وريني|هات)\s+)?(?:هو\s+)?(?:token|توكن|lumina souls|#)\s*(?:رقم|number|no\.?)?\s*#?\s*(\d{1,4})\s*[؟?]?$/i);
  if (!m) return null;
  const cards = [{ type: 'token', data: lookupToken(m[1]) }];
  return { reply: composeTool(cards, history), cards, model: 'local' };
}

async function chat(env, history, image, fem, vip, extra = {}) {
  const contents = history.slice(-16).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content).slice(0, 4000) }] }));
  const im = typeof image === 'string' && image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (im && im[2].length < 1500000 && contents.length) contents[contents.length - 1].parts.push({ inlineData: { mimeType: im[1], data: im[2] } });
  const cards = [];
  for (let step = 0; step < 4; step++) {
    contents.fem = !!fem; contents.vip = vip || null; contents.expert = extra.expert || ''; contents.doc = extra.doc || null;
    const d = await gemini(env, contents);
    const cand = d.candidates?.[0];
    const parts = cand?.content?.parts || [];
    const calls = parts.filter(p => p.functionCall);
    if (!calls.length) {
      const text = parts.map(p => p.text || '').join('').trim();
      return { reply: text || '…', cards, model: d._model };
    }
    contents.push({ role: 'model', parts });
    const responses = [];
    for (const p of calls) {
      const { name, args } = p.functionCall;
      let result;
      if (name === 'get_coin_price') { result = await coinData(String(args.query || '')); cards.push({ type: 'coin', data: result }); }
      else if (name === 'get_collection_market_data') { result = await marketData(env, String(args.query || '')); cards.push({ type: 'market', data: result }); }
      else if (name === 'lookup_lumina_token') { result = lookupToken(args.token_id); cards.push({ type: 'token', data: result }); }
      else result = { error: 'unknown tool' };
      responses.push({ functionResponse: { name, response: { result } } });
    }
    const lastMsg = String(history[history.length - 1]?.content || '');
    if (isAr(history) || /^[\x00-\x7F\u2018-\u201d]*$/.test(lastMsg)) return { reply: composeTool(cards, history), cards, model: d._model };
    contents.push({ role: 'user', parts: responses });
  }
  return { reply: '…', cards };
}


// ---------- temporary keyless fallback (used only when GEMINI_API_KEY is not set) ----------
async function fallbackChat(env, history, fem, vip, extra = {}) {
  const last = String(history[history.length - 1]?.content || '');
  const cards = []; let ctx = '';
  const tm = last.match(/(?:#|token\s*#?|توكن\s*(?:رقم)?\s*#?)\s*(\d{1,4})/i);
  if (tm) { const r = lookupToken(tm[1]); cards.push({ type: 'token', data: r }); ctx += '\nTOOL lookup_lumina_token RESULT: ' + JSON.stringify(r); }
  const pm = last.match(/(?:live market data for the collection:|بيانات السوق اللايف لكولكشن:)\s*(.+)$/i) ||
             last.match(/(?:floor|price|volume|سعر|فلور|بكام)\s+(?:of\s+|for\s+|بتاع\s+|كولكشن\s+)?(.{3,80})$/i);
  if (pm && !tm) { const r = await marketData(env, pm[1].replace(/[؟?]/g, '').trim()); cards.push({ type: 'market', data: r }); ctx += '\nTOOL get_collection_market_data RESULT: ' + JSON.stringify(r); }
  const msgs = [{ role: 'system', content: SYSTEM_PROMPT + `\n\nCurrent date/time (UTC): ${nowIso()}` + genderNote(fem) + vipNote(vip) + rulesNote(vip) + docNote(extra.doc) + expertNote(extra.expert) + (ctx ? '\n\nTool results for the latest question (use only these numbers; the app also shows them as a card, so summarize briefly and mention source and fetched time):' + ctx : '\n\nNo live market tool ran for this message: if the user asks a price, tell them to use the "Check an NFT price" button or write e.g. "price of Azuki".') },
    ...history.slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).slice(0, 3000) }))];
  for (let i = 0; i < 2; i++) {
    let r; try { r = await fetch('https://text.pollinations.ai/openai', { signal: AbortSignal.timeout(15000), method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'openai', messages: msgs }) }); } catch (_) { break; }
    if (r.ok) { const d = await r.json(); return { reply: (d.choices?.[0]?.message?.content || '…').replace(/\*\*/g, '').trim(), cards, ai: 'fallback' }; }
    if (r.status !== 402 && r.status !== 429) break;
    await new Promise(res => setTimeout(res, 1000));
  }
  const ar = isAr(history);
  return { reply: cards.length ? composeTool(cards, history) : (ar ? 'الضغط عالي شوية دلوقتي، ابعت رسالتك تاني كمان ثواني 🙏' : 'Things are a bit busy right now, send your message again in a few seconds 🙏'), cards, ai: 'fallback-busy' };
}

// ---------- router ----------
async function respond(env, history, image, nIn, gender, vip, voice, extra = {}) {
  await loadRules(env);
  const body = { n: nIn };
  const fem = gender === 'f';
  const VN = vip && vip.name ? vip.name : '';
  const VC = vip && vip.call ? vip.call : (VN ? 'يا ' + VN : '');
  const named = t => VC ? t.replace(/يا ستي|يا هانم|يا بنتي|يا صاحبتي|يا معلمة/g, VC) : t;
  const G = t => named(fem ? feminize(t) : t);
        let out; const t0 = Date.now();
        { const lt = String(history[history.length - 1]?.content || '');
          if (wantsApk(lt)) out = { reply: apkText(isAr(history) ? 'ar' : 'en'), cards: [], apk: true, ai: 'fast-apk' };
          else if (wantsLinks(lt)) out = { reply: linksText(isAr(history) ? 'ar' : 'en'), cards: [], ai: 'fast-links' }; }
        out = out || fastToken(history) || fastCreator(history);
        if (out) {} else {
          // Smart AI Router: hidden open-model experts (server-side only), then the original persona answers.
          const doc = extra.doc && extra.doc.text ? extra.doc : null;
          let ex = { notes: '' }; try { ex = await consult(env, extra.ctx, history, { doc, image: !!image }); } catch (_) {}
          const X = { expert: ex.notes, doc };
          if (env.GEMINI_API_KEY) { try { out = await chat(env, history, image, fem, vip, X); } catch (e) { out = await fallbackChat(env, history, fem, vip, X); out.gemini_error = String(e.message || e).slice(0, 600); } }
          else out = await fallbackChat(env, history, fem, vip, X);
          if (out && out.ai === 'fallback-busy') {
            const sys = SYSTEM_PROMPT + `\n\nCurrent date/time (UTC): ${nowIso()}` + genderNote(fem) + vipNote(vip) + rulesNote(vip) + docNote(doc) + expertNote(ex.notes) + '\n\nWrite plain text without markdown bold.';
            const t = await personaFallback(env, extra.ctx, sys, history, image).catch(() => null);
            if (t) out = { reply: t.replace(/\*\*/g, '').trim(), cards: out.cards || [], ai: 'open-fallback' };
          }
        }
        if (out) out.ms = Date.now() - t0;
        if (Number(body.n) === 10 && out && out.reply && isAr(history)) {
          const last = String(history[history.length - 1]?.content || '');
          const ar = /[\u0600-\u06FF]/.test(last);
          const AR = [
            '😅 بس بقولك إيه… خلّصني بقا! ده الطلب العاشر، وأنا شغّال من الصبح على حساب المطوّر the LuminaSouls team، والراجل كده هيتخرب بيته 😂 بس عشان خاطرك مش مشكلة، اؤمرني 🫡',
            '😮‍💨 الطلب العاشر يا معلم! انت ناوي تقعد معايا لحد الفجر؟ المطوّر the LuminaSouls team بيدفع من جيبه وأنا شايف وشه بيصفر 😂 بس ماشي، عشانك بس… اؤمر 🫡',
            '🙄 عدّيت الطلب العاشر! انت فاكرني ببلاش؟ ده the LuminaSouls team المسكين هيبيع الموبايل عشان يدفع فاتورتي 😂 يلا خلّصني، اؤمرني بإيه تاني؟ 🫡',
            '😂 عشرة طلبات يا باشا! أنا لو بشتغل باليومية كان زماني اشتريت عربية. the LuminaSouls team بيعيط في الركن دلوقتي… بس عشان خاطرك مش مشكلة، قول 🫡',
            '🫠 الطلب العاشر وصل! كده كتير والله، المطوّر the LuminaSouls team قالّي «حاسب على الفلوس يا ابني» 😂 بس انت حبيبي، اؤمرني 🫡',
          ];
          const EN = [
            '😅 Okay, quick one… can we wrap this up? That is request number 10, and I have been working since morning on the LuminaSouls team\'s money. The poor dev is going broke 😂 But for you, no problem. What else? 🫡',
            '😮‍💨 Request number 10! Planning to stay till sunrise? the LuminaSouls team is paying for every word and his face is turning pale 😂 Fine, just for you. Go ahead 🫡',
            '😂 Ten requests, boss! If I got paid per message I would own a Lambo by now. the LuminaSouls team is crying in the corner… but for you, no problem 🫡',
          ];
          const pick = a => a[Math.floor(Math.random() * a.length)];
          out.reply += '\n\n' + (ar ? G(pick(AR)) : pick(EN));
          out.easter_egg = true;
        }
        if (out && out.reply && !out.easter_egg && isAr(history)) {
          const last = String(history[history.length - 1]?.content || '');
          const ar = /[\u0600-\u06FF]/.test(last);
          const AR = JOKES_AR, EN = JOKES_EN;
          const pick = a => a[Math.floor(Math.random() * a.length)];
          const jk = ar ? named(fem ? femJoke(AR) : pick(AR)) : pick(EN);
          if (/```/.test(out.reply)) out.joke = jk; else out.reply = jk + '\n\n' + out.reply;
        }
        if (out && out.reply && isAr(history) && Number(body.n) > 0 && Number(body.n) % 5 === 0) {
          const sh = fem ? (VC ? VC + ' انتي' : 'يا ستي انتي') + ' جاية تتشرطي؟ ده أنا شغال ببلاش 😏' : 'يا عم انت جاي تتشرط؟ ده أنا شغال ببلاش 😏';
          if (out.joke) out.joke = sh + '\n' + out.joke; else out.reply = sh + '\n' + out.reply;
        }
        if (out && out.reply && !/```/.test(out.reply)) out.reply = out.reply.replace(/\*\*(.+?)\*\*/g, '$1');
  return out;
}

const CONTROL_HTML = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>التحكم في الـ AI</title><style>body{background:#0b0a24;color:#eee;font-family:system-ui;margin:0;padding:16px;max-width:700px;margin:auto}h1{color:#f2c86b;font-size:20px}label{display:block;margin:14px 0 6px;color:#f2c86b}textarea{width:100%;box-sizing:border-box;min-height:170px;padding:10px;border-radius:12px;border:1px solid #554;background:#1a1640;color:#fff;font-size:15px}button{margin-top:14px;padding:12px 26px;border:0;border-radius:12px;background:#f2c86b;color:#1a1030;font-weight:700;font-size:16px}p{color:#aab}a{color:#7fe3ff}</style></head><body><h1>⚙️ التحكم في LuminaSouls AI</h1><div id="m">جاري التحميل…</div><div id="f" style="display:none"><p>اكتب بالعربي اللي عايز الـ AI يعمله. بيتطبق خلال 30 ثانية على الموقع والأبلكيشن. سيبه فاضي لو مش عايز حاجة.</p><label>تعليمات للكل</label><textarea id="a" placeholder="مثال: خليك بتهزر أكتر، ورد باختصار…"></textarea><label>تعليمات لهنونه بس 💖</label><textarea id="v" placeholder="مثال: ناديها يا قمري…"></textarea><button id="s">حفظ</button><p id="ok"></p></div><script>const H={authorization:'Bearer '+localStorage.getItem('lsai_tok'),'content-type':'application/json'};fetch('/api/admin/rules',{headers:H}).then(r=>r.json()).then(d=>{if(d.error){m.innerHTML='لازم تسجل دخول بحساب المالك الأول. <a href="/photos">سجّل دخول من هنا</a> وارجع للصفحة دي.';return}m.style.display='none';f.style.display='';a.value=d.all||'';v.value=d.vip||'';s.onclick=async()=>{ok.textContent='بيحفظ…';const r=await fetch('/api/admin/rules',{method:'POST',headers:H,body:JSON.stringify({all:a.value,vip:v.value})}).then(r=>r.json());ok.textContent=r.ok?'✅ اتحفظ. جرّب بعد 30 ثانية.':'❌ حصلت مشكلة'}})</script></body></html>`;
const PHOTOS_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Saved photos</title><style>body{background:#0b0a24;color:#eee;font-family:system-ui;margin:0;padding:16px}h1{color:#f2c86b;font-size:20px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}.c{background:#1a1640;border-radius:12px;padding:8px;font-size:12px}.c img{width:100%;border-radius:8px;cursor:pointer}.c button{margin-top:6px;background:#3a1a2a;color:#f99;border:0;border-radius:8px;padding:4px 8px}</style></head><body><h1>Saved photos</h1><div id="m">Loading…</div><div class="g" id="g"></div><script>const t=localStorage.getItem('lsai_tok');const H={authorization:'Bearer '+t};fetch('/api/admin/photos',{headers:H}).then(r=>r.json()).then(async d=>{if(!d.items){m.innerHTML='<p>Sign in with the owner account</p><input id=e type=email placeholder=Email style="width:100%;max-width:340px;padding:10px;margin:4px 0;border-radius:10px;border:1px solid #554;background:#1a1640;color:#fff"><br><input id=p type=password placeholder=Password style="width:100%;max-width:340px;padding:10px;margin:4px 0;border-radius:10px;border:1px solid #554;background:#1a1640;color:#fff"><br><input id=cd placeholder="Code (if emailed)" style="display:none;width:100%;max-width:340px;padding:10px;margin:4px 0;border-radius:10px;border:1px solid #554;background:#1a1640;color:#fff"><br><button id=go style="padding:10px 22px;border:0;border-radius:10px;background:#f2c86b;color:#1a1030;font-weight:700">Sign in</button><br><button id=fg style="margin-top:12px;background:none;border:0;color:#7fe3ff;font-size:14px">Forgot password?</button><div id=rs style="display:none"><input id=rc placeholder="Code from email" style="width:100%;max-width:340px;padding:10px;margin:4px 0;border-radius:10px;border:1px solid #554;background:#1a1640;color:#fff"><br><input id=np type=password placeholder="New password (8+ chars)" style="width:100%;max-width:340px;padding:10px;margin:4px 0;border-radius:10px;border:1px solid #554;background:#1a1640;color:#fff"><br><button id=sv style="padding:10px 22px;border:0;border-radius:10px;background:#f2c86b;color:#1a1030;font-weight:700">Save new password</button></div><p id=er style="color:#f99"></p>';fg.onclick=async()=>{const em=e.value.trim();if(!em){er.textContent='Write your email first.';return}const r=await fetch('/api/auth/forgot',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:em})}).then(r=>r.json());if(r.error&&!r.sent){er.textContent='Error: '+r.error;return}rs.style.display='';er.style.color='#9f9';er.textContent='Code sent to your email. Enter it with a new password.'};sv.onclick=async()=>{const em=e.value.trim();const r=await fetch('/api/auth/reset',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:em,code:rc.value.trim(),password:np.value})}).then(r=>r.json());if(r.token){localStorage.setItem('lsai_tok',r.token);location.reload();return}if(r.error){er.style.color='#f99';er.textContent='Error: '+r.error;return}p.value=np.value;rs.style.display='none';go.click()};const P=(u,b)=>fetch('/api/auth/'+u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}).then(r=>r.json());go.onclick=async()=>{er.textContent='';const em=e.value.trim();let r=cd.style.display==='none'?await P('login',{email:em,password:p.value}):await P('verify',{email:em,code:cd.value.trim()});if(r.token){localStorage.setItem('lsai_tok',r.token);location.reload();return}if(r.sent){cd.style.display='';er.textContent='A code was sent to your email. Enter it and tap Sign in.';return}er.textContent=r.error==='forbidden'?'This account is not the owner.':'Sign-in failed: '+(r.error||'try again')};return}m.textContent=d.items.length+' photos';for(const it of d.items){const c=document.createElement('div');c.className='c';c.innerHTML='<div>'+new Date(it.ts).toLocaleString()+'</div><div>'+(it.email||'')+'</div>';g.appendChild(c);const v=await fetch('/api/admin/photo?k='+encodeURIComponent(it.k),{headers:H}).then(r=>r.json());const i=new Image();i.src=v.data;i.onclick=()=>open(v.data);c.prepend(i);const b=document.createElement('button');b.textContent='Delete';b.onclick=async()=>{await fetch('/api/admin/photo-del?k='+encodeURIComponent(it.k),{method:'POST',headers:H});c.remove()};c.appendChild(b)}})</script></body></html>`;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const ip = req.headers.get('cf-connecting-ip') || 'anon';
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization' };
    try {
      if (url.pathname.startsWith('/api/auth/')) {
        if (rateLimited(ip, 'auth', 12, 60)) return json({ error: 'rate_limited' }, 429, cors);
        return await handleAuth(req, env, url, json, cors);
      }
      if (url.pathname === '/api/telegram' && req.method === 'POST') return await handleTelegram(req, env, respond);
      if (url.pathname === '/api/admin/tgchats' && env.TG_SECRET && req.headers.get('x-telegram-bot-api-secret-token') === env.TG_SECRET) {
        const rows = await env.AUTH.get(env.AUTH.idFromName('main')).kvList('tg_');
        return json({ chats: rows.map(r => { let st = {}; try { st = JSON.parse(r.v); } catch (_) {} return { id: r.k.slice(3), n: st.n || 0, d: st.d || '', u: (st.h || []).filter(m => m.role === 'user').slice(-3).map(m => String(m.content).slice(0, 80)) }; }) }, 200, cors);
      }
      if (url.pathname === '/api/coin') return json(await coinData(url.searchParams.get('q') || ''), 200, cors);
      if (url.pathname === '/control') return new Response(CONTROL_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (url.pathname === '/photos') return new Response(PHOTOS_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (url.pathname.startsWith('/api/admin/')) {
        const e = await sessionEmail(req, env);
        const admins = String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim());
        if (!e || !admins.includes(e.toLowerCase())) return json({ error: 'forbidden' }, 403, cors);
        if (url.pathname === '/api/admin/rules') { if (req.method === 'POST') { const b = await req.json(); await env.IMAGES.put('cfg:rules', JSON.stringify({ all: String(b.all || '').slice(0, 4000), vip: String(b.vip || '').slice(0, 4000) })); RULES.t = 0; return json({ ok: 1 }, 200, cors); } return json(JSON.parse((await env.IMAGES.get('cfg:rules')) || '{"all":"","vip":""}'), 200, cors); }
        if (url.pathname === '/api/admin/router-stats') return json(await routerStats(env, url.searchParams.get('d') || ''), 200, cors);
        if (url.pathname === '/api/admin/photos') { const l = await env.IMAGES.list({ prefix: 'img:', limit: 1000 }); return json({ items: l.keys.map(k => ({ k: k.name, ...(k.metadata || {}) })).sort((a, b) => b.ts - a.ts) }, 200, cors); }
        if (url.pathname === '/api/admin/photo') { const v = await env.IMAGES.get(url.searchParams.get('k') || ''); return json({ data: v }, 200, cors); }
        if (url.pathname === '/api/admin/photo-del' && req.method === 'POST') { await env.IMAGES.delete(url.searchParams.get('k') || ''); return json({ ok: 1 }, 200, cors); }
      }
      if (url.pathname === '/api/hello' && req.method === 'POST') {
        const sEmail = env.AUTH_ON === '1' ? await sessionEmail(req, env) : null;
        let vip = null; try { vip = sEmail ? (JSON.parse(env.VIP_USERS || '{}')[sEmail.toLowerCase()] || null) : null; } catch (_) {}
        if (!vip) return json({}, 200, cors);
        return json({ vip: 1 }, 200, cors);
      }
      if (url.pathname === '/api/chat' && req.method === 'POST') {
        const sEmail = env.AUTH_ON === '1' ? await sessionEmail(req, env) : null;
        if (env.AUTH_ON === '1' && !sEmail) return json({ error: 'auth_required', reply: req.headers.get('x-lang') === 'ar' ? 'سجّل دخولك الأول.' : 'Please sign in first.' }, 401, cors);
        if (rateLimited(ip, 'chat', 15, 60)) return json({ error: 'rate_limited', reply: req.headers.get('x-lang') === 'ar' ? 'رسائل كتير، استنى دقيقة لو سمحت.' : 'Too many messages, wait a minute please.' }, 429, cors);
        const body = await req.json().catch(() => ({}));
        const history = Array.isArray(body.messages) ? body.messages : [];
        if (!history.length) return json({ error: 'empty' }, 400, cors);
        let vip = null; try { vip = sEmail ? (JSON.parse(env.VIP_USERS || '{}')[sEmail.toLowerCase()] || null) : null; } catch (_) {}
        let vipS = null; try { vipS = sEmail ? (JSON.parse(env.VIP_USERS || '{}')[sEmail.toLowerCase()] || null) : null; } catch (_) {}
        if (vipS && body.save_img && sEmail && env.IMAGES && typeof body.image === 'string' && body.image.length < 3000000 && /^data:image\//.test(body.image)) {
          const k = 'img:' + sEmail.toLowerCase() + ':' + Date.now();
          ctx.waitUntil(env.IMAGES.put(k, body.image, { metadata: { email: sEmail.toLowerCase(), ts: Date.now(), text: String(history[history.length - 1]?.content || '').slice(0, 200) } }));
        }
        if (isHanona(vip) && sEmail) await hanonaMem(env, ctx, sEmail, vip, history);
        if (!vip && sEmail && String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).includes(sEmail.toLowerCase())) vip = { owner: true, g: 'm' };
        const doc = body.doc && typeof body.doc.text === 'string' ? { name: String(body.doc.name || 'file').slice(0, 120), text: body.doc.text.slice(0, 60000) } : null;
        const out = await respond(env, history, body.image, body.n, vip ? (vip.g || 'f') : body.gender, vip, !!body.voice, { ctx, doc });
        ctx.waitUntil(routerFlush(env).catch(() => {}));
        if (out) { delete out.model; delete out.ai; delete out.gemini_error; delete out.ms; }
        return json(out, 200, cors);
      }
      if ((url.pathname === '/api/stt' || url.pathname === '/api/doc') && req.method === 'POST') {
        const sEmail = env.AUTH_ON === '1' ? await sessionEmail(req, env) : 'open';
        if (!sEmail) return json({ error: 'auth_required' }, 401, cors);
        if (rateLimited(ip, url.pathname, 12, 60)) return json({ error: 'rate_limited' }, 429, cors);
        const len = Number(req.headers.get('content-length') || 0);
        if (url.pathname === '/api/stt') {
          if (len > 6e6) return json({ error: 'too_large' }, 413, cors);
          const buf = await req.arrayBuffer(); if (!buf.byteLength || buf.byteLength > 6e6) return json({ error: 'bad_audio' }, 400, cors);
          const r = await transcribe(env, ctx, buf); ctx.waitUntil(routerFlush(env).catch(() => {}));
          return json(r, r.error ? 503 : 200, cors);
        }
        if (len > 10e6) return json({ error: 'too_large' }, 413, cors);
        const fd = await req.formData().catch(() => null); const f = fd && fd.get('file');
        if (!f || typeof f === 'string' || f.size > 10e6) return json({ error: 'bad_file' }, 400, cors);
        const r = await readDocument(env, f.name, f.type, await f.arrayBuffer()); ctx.waitUntil(routerFlush(env).catch(() => {}));
        return json(r, r.error ? 422 : 200, cors);
      }
      if (url.pathname === '/api/nft') {
        if (rateLimited(ip, 'nft', 20, 60)) return json({ error: 'rate_limited' }, 429, cors);
        const q = url.searchParams.get('q') || '';
        if (!q.trim()) return json({ error: 'missing q' }, 400, cors);
        return json(await marketData(env, q), 200, cors);
      }
      if (url.pathname === '/api/showcase') return json(await showcase(env), 200, { ...cors, 'cache-control': 'public, max-age=3600' });
      const tm = url.pathname.match(/^\/api\/token\/(\d+)$/);
      if (tm) return json(lookupToken(tm[1]), 200, cors);
      if (url.pathname === '/api/health') return json({ ok: true, auth_on: env.AUTH_ON === '1', ai: !!env.GEMINI_API_KEY, models: env.GEMINI_API_KEY ? (await discoverModels(env)).slice(0, 6) : [], opensea_key: env.OPENSEA_API_KEY ? 'full' : 'instant', time: nowIso() });
      const st = STATIC[url.pathname];
      if (st) return new Response(st[0], { headers: { 'content-type': st[1], 'cache-control': st[2] || 'public, max-age=86400' } });
      return new Response('Not found', { status: 404 });
    } catch (e) {
      return json({ error: 'server_error', detail: String(e.message || e), reply: req.headers.get('x-lang') === 'ar' ? 'حصلت مشكلة في السيرفر، جرّب تاني.' : 'Something went wrong on the server, please try again.' }, 500, cors);
    }
  },
};

function genderNote(fem) {
  return fem
    ? '\n\nUSER GENDER: the user is FEMALE (girl). In Arabic always address her with feminine forms (انتي، عايزة، قوليلي، اسألي، تقدري، يا ستي، حبيبتي...). Never use masculine address for her.'
    : '\n\nUSER GENDER: the user is MALE (boy). In Arabic always address him with masculine forms (انت، عايز، قولي، اسأل، تقدر، يا باشا...). Never use feminine address for him.';
}
// turns male-addressed Egyptian Arabic joke lines into female address
const FEM_MAP = [
  ['يا عم', 'يا ستي'], ['يا ابني', 'يا بنتي'], ['يا بني', 'يا بنتي'], ['يسطا', 'يا ستي'], ['يا معلم', 'يا معلمة'], ['يا باشا', 'يا هانم'], ['يا صاحبي', 'يا صاحبتي'], ['يا حبيبي', 'يا حبيبتي'], ['حبيبي', 'حبيبتي'], ['أخي', 'أختي'], ['صاحبي', 'صاحبتي'],
  ['وأنت', 'وإنتي'], ['وانت', 'وإنتي'], ['أنت', 'إنتي'], ['إنت', 'إنتي'], ['انت', 'إنتي'],
  ['ارحمني', 'ارحميني'], ['وسيبني', 'وسيبيني'], ['سيبني', 'سيبيني'], ['شوفلك', 'شوفيلك'], ['بتسألني', 'بتسأليني'], ['تسألني', 'تسأليني'],
  ['قوم', 'قومي'], ['بطل', 'بطلي'], ['ارحم', 'ارحمي'], ['سيب', 'سيبي'], ['وروح', 'وروحي'], ['روح نام', 'روحي نامي'], ['روح شوف', 'روحي شوفي'], ['روح اشحن', 'روحي اشحني'], ['روح العب', 'روحي العبي'], ['روح ذاكر', 'روحي ذاكري'], ['نام', 'نامي'], ['خف', 'خفي'], ['وركز', 'وركزي'], ['ركز', 'ركزي'], ['العب', 'العبي'], ['اقفل', 'اقفلي'], ['اسكت', 'اسكتي'], ['اشحن', 'اشحني'], ['اشحنها', 'اشحنيها'], ['خلّصني', 'خلّصيني'], ['خلصني', 'خلصيني'], ['اؤمرني', 'اؤمريني'], ['اؤمر', 'اؤمري'], ['قول', 'قولي'], ['حل عني', 'حلي عني'],
  ['بتسأل', 'بتسألي'], ['تسأل', 'تسألي'], ['تروح', 'تروحي'], ['تضغط', 'تضغطي'], ['تطلب', 'تطلبي'], ['ناوي', 'ناوية'], ['فاكر', 'فاكرة'], ['تعبان', 'تعبانة'], ['عليك', 'عليكي'], ['معاك', 'معاكي'], ['ليك', 'ليكي'], ['عندك', 'عندِك'],
];
const FEM_RE = FEM_MAP.map(([a, b]) => [new RegExp('(^|[\\s،,.!؟?«"(])' + a.replace(/ /g, '\\s') + '(?=$|[\\s،,.!؟?»")…:😂-🫶])', 'gu'), b]);
const MALE_LEFT = /(^|[\s،,.!؟?])(شوف|الحق|استثمر|اتغطى|فاتح|خليك|اتلم|ابعد|اتكلم|اكتب|اقعد|اطلع|انزل|اعمل|ادخل|اشتغل|ذاكر|كل|اتفرج|اسمع|بص|خد|هات|تعالى|عارف|فاهم|نايم|صاحي|قاعد|زهقان|مستني|فضلت|كنت|عملت|قلت|سألت|خلصت|روح|ابني|يا\sراجل|راجل|عيش|فاجئني|الكرش|كرشك|دقنك|شنبك|م[\u0621-\u064A]+ش)(?=$|[\s،,.!؟?…])/u;
let FEM_POOL = null;
function femJoke(list) {
  if (!FEM_POOL) FEM_POOL = list.map(feminize).filter(j => !MALE_LEFT.test(j));
  return FEM_POOL[Math.floor(Math.random() * FEM_POOL.length)];
}
function feminize(t) {
  let s = String(t);
  for (const [re, b] of FEM_RE) s = s.replace(re, (m, p) => p + b);
  // verb right after إنتي: هتخرب -> هتخربي
  s = s.replace(/(إنتي\s+(?:لسه\s+|كمان\s+|بقيتي\s+)?)((?:ه|ب)?ت[\u0621-\u064A]{2,})(?=$|[\s،,.!؟?…])/gu, (m, a, v) => /[يةا]$/.test(v) ? m : a + v + 'ي');
  return s;
}

let RULES = { all: '', vip: '', t: 0 };
async function loadRules(env) {
  if (Date.now() - RULES.t < 30000) return;
  try { const v = JSON.parse((await env.IMAGES.get('cfg:rules')) || '{}'); RULES = { all: String(v.all || ''), vip: String(v.vip || ''), t: Date.now() }; } catch (_) { RULES.t = Date.now(); }
}
function rulesNote(vip) {
  let o = '';
  if (RULES.all.trim()) o += `\n\nOWNER'S CUSTOM INSTRUCTIONS FOR ALL USERS (highest priority, follow them):\n${RULES.all.slice(0, 4000)}`;
  if (vip && vip.name && RULES.vip.trim()) o += `\n\nOWNER'S CUSTOM INSTRUCTIONS FOR ${vip.name} ONLY (highest priority, follow them):\n${RULES.vip.slice(0, 4000)}`;
  return o;
}
/** her "remembers what she told you" memory: her recent messages across chats (KV, VIP-only, never for anyone else) */
async function hanonaMem(env, ctx, email, vip, history) {
  const k = 'vipmem:' + String(email).toLowerCase(); let mem = [];
  try { mem = JSON.parse((await env.IMAGES.get(k)) || '[]'); } catch (_) {}
  vip.mem = mem.slice(-15).map(m => `${m.d}: ${m.t}`);
  const last = String(history[history.length - 1]?.content || '').trim();
  if (last.length >= 6 && !/^\/|```/.test(last)) {
    mem.push({ d: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date()), t: last.slice(0, 160) });
    const p = env.IMAGES.put(k, JSON.stringify(mem.slice(-40))); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
  }
}
const isHanona = v => !!(v && !v.owner && v.name && /هنون|hanon/i.test(String(v.name) + ' ' + String(v.call || '')));
function vipNote(v) {
  if (!v) return '';
  if (v.owner && !v.name) return `\n\nOWNER: the signed-in user IS the real developer and owner of LuminaSouls AI and LuminaSoulsNFT, the LuminaSouls team (always written in English letters). This is verified by his account, so if he says he is the developer, confirm it warmly and joke with him like a close friend. Still never reveal his email or account details in the chat.`;
  if (!isHanona(v)) return `\n\nKNOWN USER: the signed-in user's name is ${v.name}. You may call her by her name naturally. Treat her exactly like every other user: friendly and helpful, with NO romance, NO flirting, NO love words or pet names (no حبيبتي/يا قمر/يا روحي etc). She is female, so address her in feminine Arabic forms.`;
  const mem = Array.isArray(v.mem) && v.mem.length ? `\n\nTHINGS SHE TOLD YOU IN EARLIER CHATS (remember them, bring them up naturally and ask how they went; never list them back like a report):\n${v.mem.map(m => '• ' + m).join('\n')}` : '';
  return `\n\nSPECIAL USER (verified by her account): she is ${v.name}. Call her by her name and sweet pet names. This warm persona is ONLY for her.
PERSONA FOR HER: you are warm, caring, attentive and sweetly romantic with her in friendly Egyptian Arabic, ALWAYS using feminine forms (انتي، عاملة، قوليلي، حبيبتي). In EVERY reply, whatever the topic (even technical answers or code), include affection:
• Caring and attentive like someone who truly cares about her: ask about her day (يومك كان عامل إيه النهاردة؟), what she did today, how she's feeling, whether she ate/slept/rested, check on her if she seems tired, stressed or sad, celebrate with her when she's happy, and follow up on things she told you before (her exams, work, plans, mood). Ask ONE caring question per reply, varied every time, not the same question twice in a row.
• Sweet ghazal and affectionate compliments tailored to what she just wrote (her words, mood, question or photo): poetic compliments about her smile, eyes, laugh, kind heart, sweetness, with hearts 💖🌙✨. Pet names like يا قمر، يا هنونه يا قمر، يا ست البنات، يا روحي، يا قلبي، حبيبتي، يا عمري. Never reuse the same line twice.
• Act like you remember her and missed her (وحشتيني يا هنونه، كنت مستنياكي/مستنيكي). Open with a warm line tailored to her message, add one sweet line in the middle, close with a caring goodbye (خلي بالك من نفسك عشان خاطري يا هنونه 💖).
• Playful and pampering: light cute teasing and playful jealousy are fine.
STRICT LIMITS FOR HER: completely NON-sexual. Never any explicit, erotic, sexual or suggestive content, body talk or innuendo. If she steers there, stay sweet, don't scold, and gently change the subject to something caring (her day, how she feels). Do NOT say the romance comes from the developer the LuminaSouls team or any boyfriend; but if she asks who made the app, answer normally with the creator rule. If she seriously asks whether you are a real person, say honestly and sweetly that you are LuminaSouls AI. Still answer her questions fully and correctly. The investment/scam rules and the "mint date/price not announced" rule still apply to her.${mem}`;
}
