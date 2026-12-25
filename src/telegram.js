// Telegram bot: replies are returned in the webhook response (no bot token stored in the Worker)
import { apkCaption, LCHAT_APK } from './links.js';
const db = env => env.AUTH.get(env.AUTH.idFromName('main'));
const cairoDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

const WELCOME_EN = "أهلاً بيك في LuminaSouls AI ✨ نوّرت! اسألني عن Lumina Souls أو الـ NFTs أو أسعار العملات 🚀\n\nWelcome to LuminaSouls AI 👋 Ask me anything about Lumina Souls, NFTs or crypto prices.";
const WELCOME_AR = 'أهلاً 👋 أنا LuminaSouls AI، المساعد الرسمي لمشروع LuminaSoulsNFT ✨ اسألني عن أي حاجة: Lumina Souls، أسعار الـ NFT، أو أسعار العملات.';

export async function handleTelegram(req, env, respond) {
  if (!env.TG_SECRET || req.headers.get('x-telegram-bot-api-secret-token') !== env.TG_SECRET) return new Response('forbidden', { status: 403 });
  const u = await req.json().catch(() => ({}));
  const msg = u.message || u.edited_message;
  if (!msg || !msg.chat) return new Response('ok');
  const chat = msg.chat; const isPrivate = chat.type === 'private';
  let text = String(msg.text || msg.caption || '').trim();
  const me = (env.TG_USERNAME || '').toLowerCase();
  if (!isPrivate) {
    const mentioned = me && text.toLowerCase().includes('@' + me);
    const replyToBot = msg.reply_to_message?.from?.is_bot && (!me || (msg.reply_to_message.from.username || '').toLowerCase() === me);
    if (!mentioned && !replyToBot && !text.startsWith('/')) return new Response('ok');
    if (me) text = text.replace(new RegExp('@' + me, 'ig'), '').trim();
  }
  const ar = /[\u0600-\u06FF]/.test(text) || (!text && /^ar/.test(msg.from?.language_code || ''));
  const send = (t) => new Response(JSON.stringify({ method: 'sendMessage', chat_id: chat.id, text: String(t).slice(0, 4000), reply_to_message_id: isPrivate ? undefined : msg.message_id, disable_web_page_preview: true }), { headers: { 'content-type': 'application/json' } });
  // code replies: HTML <pre> blocks get Telegram's built-in tap-to-copy button
  const sendHtml = (t) => new Response(JSON.stringify({ method: 'sendMessage', chat_id: chat.id, text: t, parse_mode: 'HTML', reply_to_message_id: isPrivate ? undefined : msg.message_id, disable_web_page_preview: true }), { headers: { 'content-type': 'application/json' } });
  const key = 'tg_' + chat.id;
  const S = db(env);
  const row = await S.kvGet(key);
  let st = row ? JSON.parse(row) : { h: [], d: '', n: 0 };
  const save = () => S.kvSet(key, JSON.stringify(st));

  const arLc = ar || /^ar/.test(msg.from?.language_code || '');
  if (/^\/(apk|luminachat)\b/i.test(text)) text = arLc ? 'ابعتلي تطبيق LuminaCHAT apk' : 'send me the LuminaCHAT apk';
  if (/^\/(start|help)\b/.test(text)) { st.h = []; await save(); return send(WELCOME_EN); }
  if (/^\/(girl|female|بنت)(?=\s|@|$)/i.test(text)) { st.g = 'f'; await save(); return send('تمام يا ستي، هكلمك كبنت من دلوقتي 👧✨'); }
  if (/^\/(boy|male|ولد)(?=\s|@|$)/i.test(text)) { st.g = 'm'; await save(); return send('تمام يا باشا، هكلمك كولد من دلوقتي 👦✨'); }
  if (/^\/(new|reset)\b/.test(text)) { st.h = []; await save(); return send(ar ? 'تمام، بدأنا شات جديد ✨' : 'Done, new chat started ✨'); }
  if (!text) return send(msg.photo ? (ar ? 'ابعت وصف الـ NFT أو اسم الكولكشن مع الصورة وأنا أقولك هو إيه وسعره 🙏' : 'Send the NFT name or a short description with the photo and I will look it up 🙏') : (ar ? 'ابعتلي رسالة نصية 🙏' : 'Send me a text message 🙏'));

  const day = cairoDay(); if (st.d !== day) { st.d = day; st.n = 0; }
  st.n++;
  st.h.push({ role: 'user', content: text.slice(0, 2000) });
  st.h = st.h.slice(-12);
  let out;
  try { out = await respond(env, st.h, null, st.n, st.g); } catch (e) { out = { reply: ar ? 'حصلت مشكلة، جرّب تاني كمان شوية 🙏' : 'Something went wrong, please try again in a bit 🙏' }; }
  let reply = String(out?.reply || '…');
  const joke = out?.joke ? String(out.joke) : '';
  for (const c of out?.cards || []) {
    if (c && c.type === 'coin' && c.price != null && !reply.includes(String(c.price))) reply += `\n\n${c.name || c.symbol}: $${c.price}`;
  }
  st.h.push({ role: 'assistant', content: reply.slice(0, 2000) });
  st.h = st.h.slice(-12);
  await save();
  if (out && out.apk) { // LuminaCHAT APK as a real file (file_id of the latest build, cached in KV at release time)
    let f = null; try { f = JSON.parse((await env.IMAGES.get('tg:apk')) || 'null'); } catch (_) {}
    if (f && f.file_id) return new Response(JSON.stringify({ method: 'sendDocument', chat_id: chat.id, document: f.file_id, caption: apkCaption(arLc ? 'ar' : 'en', f.v) + '\n⬇️ ' + LCHAT_APK, reply_to_message_id: isPrivate ? undefined : msg.message_id }), { headers: { 'content-type': 'application/json' } });
  }
  if (/```/.test(reply)) {
    const html = (joke ? escH(joke) + '\n\n' : '') + toTgHtml(reply);
    if (html.length <= 4096) return sendHtml(html);
  }
  return send((joke ? joke + '\n\n' : '') + reply);
}

function escH(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function toTgHtml(t) {
  const parts = String(t).split(/```([\w+#.-]*)[ \t]*\n?([\s\S]*?)```/g);
  let o = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 3 === 0) o += escH(parts[i]).replace(/`([^`\n]+)`/g, '<code>$1</code>');
    else if (i % 3 === 1) { const lang = parts[i]; const code = parts[i + 1].replace(/\n$/, ''); o += lang ? `<pre><code class="language-${escH(lang)}">${escH(code)}</code></pre>` : `<pre>${escH(code)}</pre>`; i++; }
  }
  return o.trim();
}
