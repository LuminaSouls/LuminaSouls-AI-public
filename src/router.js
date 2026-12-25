// Smart AI Router for LuminaSouls AI.
// The original persona (kb.js SYSTEM_PROMPT, unchanged) and Gemini stay the brain and the voice.
// Open models on Cloudflare Workers AI are hidden "experts": the router picks them per request,
// their drafts are handed to Gemini as private notes, and Gemini answers in the original persona.
// Nothing about routing or model names is ever returned to the client.
// Monitoring keeps counters only (engine, route, calls, errors, latency, neurons). No user text, no emails.

export const DAILY_NEURON_CAP = 8000; // Workers AI free allocation is 10,000/day; keep 20% margin

const E = {
  coder:   { id: '@cf/qwen/qwen2.5-coder-32b-instruct', nIn: 60000, nOut: 90909, ms: 14000 },
  reason:  { id: '@cf/openai/gpt-oss-120b', nIn: 31818, nOut: 68182, ms: 16000, oss: true },
  math:    { id: '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b', nIn: 45170, nOut: 443756, ms: 18000 },
  docs:    { id: '@cf/qwen/qwen3-30b-a3b-fp8', nIn: 4625, nOut: 30475, ms: 14000 },
  general: { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', nIn: 26668, nOut: 204805, ms: 12000 },
  vision:  { id: '@cf/meta/llama-4-scout-17b-16e-instruct', nIn: 24545, nOut: 77273, ms: 14000 },
  fast:    { id: '@cf/meta/llama-3.1-8b-instruct-fast', nIn: 4119, nOut: 34868, ms: 8000 },
  stt:     { id: '@cf/openai/whisper-large-v3-turbo', perMin: 47 },
};

// ---------- monitoring (in-memory, flushed to KV at most once a minute per isolate) ----------
const day = () => new Date().toISOString().slice(0, 10);
let STATS = null, LAST_FLUSH = 0, USED = { d: '', n: 0, t: 0 };
function st() { if (!STATS || STATS.d !== day()) STATS = { d: day(), e: {}, r: {}, err: [] }; return STATS; }
export function track(engine, ok, ms, neurons, code) {
  const s = st(); const x = s.e[engine] || (s.e[engine] = { calls: 0, errors: 0, ms: 0, neurons: 0 });
  x.calls++; if (!ok) { x.errors++; s.err.push({ t: new Date().toISOString().slice(11, 19), engine, code: String(code || 'error').slice(0, 60) }); s.err = s.err.slice(-20); }
  x.ms += ms || 0; x.neurons += neurons || 0;
}
function route(name) { const s = st(); s.r[name] = (s.r[name] || 0) + 1; }
export async function flush(env, force) {
  if (!env.IMAGES || !STATS || (!force && Date.now() - LAST_FLUSH < 60000)) return;
  LAST_FLUSH = Date.now();
  const k = 'rt:log:' + STATS.d; let cur = {};
  try { cur = JSON.parse((await env.IMAGES.get(k)) || '{}'); } catch (_) {}
  cur.e = cur.e || {}; cur.r = cur.r || {}; cur.err = cur.err || [];
  for (const [n, v] of Object.entries(STATS.e)) { const c = cur.e[n] || (cur.e[n] = { calls: 0, errors: 0, ms: 0, neurons: 0 }); for (const f of ['calls', 'errors', 'ms', 'neurons']) c[f] = Math.round((c[f] + v[f]) * 100) / 100; }
  for (const [n, v] of Object.entries(STATS.r)) cur.r[n] = (cur.r[n] || 0) + v;
  cur.err = [...cur.err, ...STATS.err].slice(-30);
  STATS = { d: STATS.d, e: {}, r: {}, err: [] };
  await env.IMAGES.put(k, JSON.stringify(cur), { expirationTtl: 60 * 86400 });
}
export async function stats(env, d) {
  await flush(env, true);
  let cur = {}; try { cur = JSON.parse((await env.IMAGES.get('rt:log:' + (d || day()))) || '{}'); } catch (_) {}
  return { day: d || day(), neuron_cap: DAILY_NEURON_CAP, neurons_used_estimate: await neuronsUsed(env), ...cur };
}
async function neuronsUsed(env) {
  if (USED.d === day() && Date.now() - USED.t < 60000) return USED.n;
  const n = Number(await env.IMAGES.get('rt:n:' + day())) || 0; USED = { d: day(), n: Math.max(n, USED.d === day() ? USED.n : 0), t: Date.now() }; return USED.n;
}
async function addNeurons(env, n, ctx) {
  await neuronsUsed(env); USED.n += n;
  const p = env.IMAGES.put('rt:n:' + day(), String(Math.ceil(USED.n)), { expirationTtl: 172800 });
  if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
}

// ---------- call one open model ----------
const estTok = s => Math.ceil(String(s || '').length / 3);
function pick(r) {
  if (!r) return '';
  if (typeof r.response === 'string') return r.response;
  if (r.choices && r.choices[0]) return r.choices[0].message?.content || r.choices[0].text || '';
  if (Array.isArray(r.output)) for (const o of r.output) if (o.type === 'message') for (const c of (o.content || [])) if (c.text) return c.text;
  return '';
}
export async function runModel(env, ctx, name, messages, maxTok = 900) {
  const m = E[name]; const t0 = Date.now();
  if (!env.AI) { track(name, false, 0, 0, 'no_binding'); return null; }
  const budget = (estTok(JSON.stringify(messages)) * m.nIn + maxTok * m.nOut) / 1e6;
  if ((await neuronsUsed(env)) + budget > DAILY_NEURON_CAP) { track(name, false, 0, 0, 'daily_cap'); return null; }
  try {
    const input = m.oss ? { input: messages, reasoning: { effort: 'low' } } : { messages, max_tokens: maxTok, temperature: 0.3 };
    const r = await Promise.race([env.AI.run(m.id, input), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), m.ms))]);
    let text = String(pick(r) || '').replace(/<think>[\s\S]*?<\/think>/g, ''); if (text.includes('</think>')) text = text.split('</think>').pop();
    text = text.trim(); if (!text) throw new Error('empty');
    const u = r.usage || {}; const cost = ((u.prompt_tokens || estTok(JSON.stringify(messages))) * m.nIn + (u.completion_tokens || estTok(text)) * m.nOut) / 1e6;
    await addNeurons(env, cost, ctx); track(name, true, Date.now() - t0, cost);
    return text;
  } catch (e) { track(name, false, Date.now() - t0, 0, /4006|quota|limit/i.test(e.message) ? 'quota' : e.message); return null; }
}

// ---------- classify the request (free, instant, server-side only) ----------
export function classify(history, opts = {}) {
  const t = String(history[history.length - 1]?.content || '');
  const L = t.toLowerCase();
  const code = /```|\b(code|function|python|javascript|typescript|java|kotlin|swift|c\+\+|c#|php|sql|regex|html|css|react|node|api|bug|error|exception|stack ?trace|compile|script|solidity|smart contract)\b|كود|برمج|سكربت|سكريبت|دالة|فانكشن|ايرور|إيرور|خطأ في الكود/i.test(t);
  const math = /(\d+\s*[\+\-\*\/\^×÷]\s*\d+)|\b(solve|calculate|equation|integral|derivative|proof|probability)\b|احسب|معادلة|اثبت|تفاضل|تكامل|احتمال|مسألة/i.test(t);
  const deep = t.length > 500 || /\b(explain in detail|compare|step by step|plan|strategy|analy[sz]e|pros and cons)\b|بالتفصيل|قارن|مقارنة|خطة|استراتيجية|حلل|تحليل|خطوة بخطوة|مميزات وعيوب/i.test(L);
  const r = [];
  if (opts.doc) r.push('docs');
  if (code) r.push('coder');
  if (math) r.push('math');
  if (deep && !code) r.push('reason');
  if (code && deep) r.push('reason'); // multi-model: coder + reasoner, merged by the persona
  const kind = opts.doc ? 'document' : code ? 'code' : math ? 'math' : deep ? 'deep' : opts.image ? 'image' : 'chat';
  return { kind, experts: [...new Set(r)].slice(0, 2) };
}

const EXPERT_SYS = 'You are a specialist assistant helping another assistant. Give a correct, complete, well-structured draft answer to the user\'s latest request. Be precise. Code goes in fenced code blocks. No greetings, no jokes, no persona. If the user wrote Arabic, you may answer in Arabic or English; the other assistant will rewrite it.';

// Ask the chosen experts in parallel. Returns private notes for the persona model, or ''.
export async function consult(env, ctx, history, opts = {}) {
  const c = classify(history, opts); route(c.kind);
  if (!c.experts.length) return { notes: '', kind: c.kind };
  const hist = history.slice(-6).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 4000) })).filter(m => m.content);
  if (opts.doc && hist.length) { const l = hist[hist.length - 1]; l.content = `DOCUMENT "${opts.doc.name}":\n${opts.doc.text.slice(0, 24000)}\n\nUSER REQUEST ABOUT THE DOCUMENT:\n${l.content}`; }
  const outs = await Promise.all(c.experts.map(n => runModel(env, ctx, n, [{ role: 'system', content: EXPERT_SYS }, ...hist], n === 'math' ? 1600 : 1200).then(x => x && [n, x])));
  const got = outs.filter(Boolean);
  if (!got.length) return { notes: '', kind: c.kind };
  const notes = got.map(([n, x], i) => `[Expert draft ${i + 1}${n === 'coder' ? ' (code)' : n === 'math' ? ' (math)' : n === 'docs' ? ' (document)' : ''}]\n${x.slice(0, 7000)}`).join('\n\n');
  return { notes, kind: c.kind };
}

// Added to the ORIGINAL system prompt at call time (kb.js itself is not modified).
export function expertNote(notes) {
  if (!notes) return '';
  return `\n\nPRIVATE EXPERT NOTES (internal, the user cannot see them): specialist helpers prepared the drafts below for the user's latest message. Check them, keep only what is correct, merge them, and answer in YOUR OWN persona, style, language and humor exactly as you always do. Never mention experts, drafts, other models, engines or that you got help. Keep code blocks exact when you include code.\n${notes}`;
}
export function docNote(doc) {
  if (!doc || !doc.text) return '';
  return `\n\nATTACHED DOCUMENT from the user, named "${String(doc.name || 'file').slice(0, 80)}" (use it to answer; quote it when helpful):\n${doc.text.slice(0, 12000)}`;
}

// Last-resort persona answer from open models when Gemini and the existing backup both failed.
export async function personaFallback(env, ctx, system, history, image) {
  const hist = history.slice(-10).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 3000) })).filter(m => m.content);
  if (image && /^data:image\/(jpeg|png|webp);base64,/.test(image) && image.length < 1500000 && hist.length) {
    const l = hist.pop();
    const t = await runModel(env, ctx, 'vision', [{ role: 'system', content: system }, ...hist, { role: 'user', content: [{ type: 'text', text: l.content }, { type: 'image_url', image_url: { url: image } }] }]);
    if (t) return t;
    hist.push(l);
  }
  return (await runModel(env, ctx, 'general', [{ role: 'system', content: system }, ...hist])) || (await runModel(env, ctx, 'fast', [{ role: 'system', content: system }, ...hist]));
}

// Speech to text (voice messages). Audio stays in memory only.
export async function transcribe(env, ctx, bytes) {
  const t0 = Date.now();
  if (!env.AI) return { error: 'no_ai' };
  if ((await neuronsUsed(env)) + 60 > DAILY_NEURON_CAP) { track('stt', false, 0, 0, 'daily_cap'); return { error: 'busy' }; }
  try {
    let b64 = ''; const u8 = new Uint8Array(bytes); for (let i = 0; i < u8.length; i += 32768) b64 += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    const r = await env.AI.run(E.stt.id, { audio: btoa(b64) });
    const text = String(r?.text || '').trim();
    const mins = Math.max(0.1, (r?.transcription_info?.duration || u8.length / 16000) / 60);
    await addNeurons(env, mins * E.stt.perMin, ctx); track('stt', !!text, Date.now() - t0, mins * E.stt.perMin, text ? '' : 'empty');
    return { text, lang: r?.transcription_info?.language || null };
  } catch (e) { track('stt', false, Date.now() - t0, 0, e.message); return { error: 'stt_failed' }; }
}

// Documents (PDF, Word, Excel, images, HTML, text...) to plain text via Workers AI conversion.
export async function readDocument(env, name, type, bytes) {
  const t0 = Date.now();
  const n = String(name || 'file').slice(0, 120);
  try {
    if (/^text\/|json|xml|javascript|csv/.test(type || '') || /\.(txt|md|csv|json|js|ts|py|java|kt|c|cpp|cs|php|rb|go|rs|sql|html|css|xml|yml|yaml|sh|sol|log)$/i.test(n)) {
      const text = new TextDecoder().decode(bytes).slice(0, 60000); track('doc-text', true, Date.now() - t0, 0); return { name: n, text };
    }
    if (!env.AI || !env.AI.toMarkdown) return { error: 'unsupported' };
    const r = await env.AI.toMarkdown([{ name: n, blob: new Blob([bytes], { type: type || 'application/octet-stream' }) }]);
    const d = Array.isArray(r) ? r[0] : r;
    if (!d || d.format === 'error' || !d.data) { track('doc-convert', false, Date.now() - t0, 0, d && d.error); return { error: 'unreadable' }; }
    track('doc-convert', true, Date.now() - t0, 0);
    return { name: n, text: String(d.data).slice(0, 60000) };
  } catch (e) { track('doc-convert', false, Date.now() - t0, 0, e.message); return { error: 'unreadable' }; }
}
