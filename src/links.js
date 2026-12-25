// Official LuminaSouls links + LuminaCHAT facts, shared by the website AI, the Telegram bot and LuminaCHAT's Lumina AI.
// Only links that already exist in the project files (kb.js / site / Workers). Never add guessed links here.
export const LCHAT_WEB = 'https://luminachat.mt189991.workers.dev';
export const LCHAT_APK = 'https://luminachat.mt189991.workers.dev/download/LuminaCHAT.apk';
export const AI_WEB = 'https://luminasouls-ai.mt189991.workers.dev';
export const TG_BOT = 'https://t.me/LuminaSoulsAI_bot';

const L = {
  ar: { head: 'روابط Lumina Souls الرسمية 👇', site: 'الموقع', x: 'X (تويتر)', ig: 'إنستجرام', dc: 'ديسكورد', ai: 'LuminaSouls AI (تطبيق الويب)', tg: 'بوت تليجرام', chat: 'LuminaCHAT (ويب)', apk: 'LuminaCHAT لأندرويد (APK)', sup: 'الدعم', more: 'صفحات الموقع', rar: 'الندرة', dist: 'التوزيع والخطة', q: 'المهام', lb: 'الترتيب', warn: 'دي الروابط الرسمية بس. أي لينك تاني باسمنا متدخلش عليه.' },
  en: { head: 'Official Lumina Souls links 👇', site: 'Website', x: 'X', ig: 'Instagram', dc: 'Discord', ai: 'LuminaSouls AI (web app)', tg: 'Telegram bot', chat: 'LuminaCHAT (web)', apk: 'LuminaCHAT for Android (APK)', sup: 'Support', more: 'Website pages', rar: 'Rarity', dist: 'Distribution & roadmap', q: 'Quests', lb: 'Leaderboard', warn: 'These are the only official links. Ignore any other link using our name.' },
  fr: { head: 'Liens officiels de Lumina Souls 👇', site: 'Site web', x: 'X', ig: 'Instagram', dc: 'Discord', ai: 'LuminaSouls AI (app web)', tg: 'Bot Telegram', chat: 'LuminaCHAT (web)', apk: 'LuminaCHAT pour Android (APK)', sup: 'Support', more: 'Pages du site', rar: 'Rareté', dist: 'Distribution et feuille de route', q: 'Quêtes', lb: 'Classement', warn: 'Ce sont les seuls liens officiels. Ignorez tout autre lien utilisant notre nom.' },
  es: { head: 'Enlaces oficiales de Lumina Souls 👇', site: 'Sitio web', x: 'X', ig: 'Instagram', dc: 'Discord', ai: 'LuminaSouls AI (app web)', tg: 'Bot de Telegram', chat: 'LuminaCHAT (web)', apk: 'LuminaCHAT para Android (APK)', sup: 'Soporte', more: 'Páginas del sitio', rar: 'Rareza', dist: 'Distribución y hoja de ruta', q: 'Misiones', lb: 'Clasificación', warn: 'Estos son los únicos enlaces oficiales. Ignora cualquier otro enlace con nuestro nombre.' },
  tr: { head: 'Resmi Lumina Souls bağlantıları 👇', site: 'Web sitesi', x: 'X', ig: 'Instagram', dc: 'Discord', ai: 'LuminaSouls AI (web uygulaması)', tg: 'Telegram botu', chat: 'LuminaCHAT (web)', apk: 'Android için LuminaCHAT (APK)', sup: 'Destek', more: 'Site sayfaları', rar: 'Nadirlik', dist: 'Dağıtım ve yol haritası', q: 'Görevler', lb: 'Sıralama', warn: 'Resmi bağlantılar yalnızca bunlar. Adımızı kullanan başka bağlantılara güvenmeyin.' },
};
export function linksText(lang) {
  const t = L[lang] || L.en;
  return [t.head, '',
    `• ${t.site}: https://luminasouls.xyz`,
    `• ${t.x}: https://x.com/LuminaSoulsNFT`,
    `• ${t.ig}: https://www.instagram.com/luminasoulsnft/ (@luminasoulsnft)`,
    `• ${t.dc}: https://discord.gg/6QXdVPdpK6`,
    `• ${t.ai}: ${AI_WEB}`,
    `• ${t.tg}: ${TG_BOT}`,
    `• ${t.chat}: ${LCHAT_WEB}`,
    `• ${t.apk}: ${LCHAT_APK}`,
    `• ${t.sup}: support@luminasouls.xyz · https://luminasouls.xyz/support`,
    '', `${t.more}:`,
    `• ${t.rar}: https://luminasouls.xyz/classification`,
    `• ${t.dist}: https://luminasouls.xyz/distribution`,
    `• ${t.q}: https://luminasouls.xyz/quests`,
    `• ${t.lb}: https://luminasouls.xyz/leaderboard`,
    '', t.warn].join('\n');
}
const A = {
  ar: `ده LuminaCHAT 💬 تطبيق شات ومكالمات مجاني من فريق LuminaSouls: شات فردي وجروبات، رسايل صوتية، صور وفيديو، حالات، مكالمات صوت وفيديو (لحد 6 أشخاص)، ومشاركة الشاشة، وفيه Lumina AI جوّاه.\n📱 التطبيق لأندرويد بس (APK، مش على Play Store ومفيش نسخة آيفون لسه)، وتقدر تستخدمه من المتصفح كمان.\n\n⬇️ تحميل أحدث نسخة: ${LCHAT_APK}\n🌐 نسخة الويب: ${LCHAT_WEB}\n\nبعد التحميل افتح الملف واسمح بـ"تثبيت تطبيقات غير معروفة" لو طلب. لو Play Protect حذّرك اضغط "مزيد من التفاصيل" ← "التثبيت على أي حال" (ده بيظهر عشان التطبيق مش من Play Store). نزّله من اللينك الرسمي ده بس.`,
  en: `This is LuminaCHAT 💬 a free chat and calling app by the LuminaSouls team: 1:1 and group chats, voice notes, photos and videos, status updates, voice and video calls (up to 6 people), screen sharing, with Lumina AI built in.\n📱 The app is Android only (APK, not on the Play Store, no iPhone version yet), and it also works in the browser.\n\n⬇️ Download the latest version: ${LCHAT_APK}\n🌐 Web version: ${LCHAT_WEB}\n\nOpen the downloaded file and allow "Install unknown apps" if asked. If Play Protect warns you, tap "More details" → "Install anyway" (it shows because the app isn't from the Play Store). Only download it from this official link.`,
};
export function apkText(lang) { return A[lang] || A.en; }
/** short caption for the Telegram document (1024 chars max) */
export function apkCaption(lang, ver) {
  return lang === 'ar'
    ? `LuminaCHAT${ver ? ' v' + ver : ''} لأندرويد 📱\nشات ومكالمات صوت وفيديو ومشاركة شاشة، مجاني من فريق LuminaSouls.\nافتح الملف ← تثبيت. لو Play Protect حذّرك: "مزيد من التفاصيل" ← "التثبيت على أي حال".\n🌐 الويب: ${LCHAT_WEB}`
    : `LuminaCHAT${ver ? ' v' + ver : ''} for Android 📱\nFree chat, voice/video calls and screen sharing by the LuminaSouls team.\nOpen the file → Install. If Play Protect warns: "More details" → "Install anyway".\n🌐 Web: ${LCHAT_WEB}`;
}

// ---- intent detection (fast paths: answered instantly and exactly, no model involved) ----
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const CHAT_RE = /(lumina\s*chat|luminachat|\bl\s*chat\b|لومينا\s*شات|لومينا\s*تشات|تطبيق\s*(ال)?شات|ابلكيشن\s*(ال)?شات|برنامج\s*(ال)?شات)/i;
const APK_RE = /\bapk\b|اي\s*بي\s*كي|ابك/i;
const GET_RE = /(download|install|send|get|give|link|where|update|latest|apk|نزل|نزّل|تنزيل|حمل|تحميل|ثبت|تثبيت|ابعت|ابعتلي|هات|عايز|عاوز|محتاج|لينك|رابط|فين|اجيب|احمل|انزل|تحديث|اخر\s*نسخه|النسخه)/i;
/** user asks for the LuminaCHAT app / APK */
export function wantsApk(text) {
  const t = norm(text); if (t.length > 300) return false;
  if (APK_RE.test(t) && (CHAT_RE.test(t) || GET_RE.test(t))) return true;
  return CHAT_RE.test(t) && GET_RE.test(t);
}
const LINKS_RE = /(\blinks\b|\burls?\b|socials?|social\s*media|official\s*(accounts?|pages?|channels?)|روابط|لينكات|اللينكات|الروابط|لينكاتكم|روابطكم|حساباتكم|الحسابات\s*الرسميه|السوشيال|صفحاتكم|liens|enlaces|bağlantı|linkler)/i;
const LINK1_RE = /(\blink\b|لينك|رابط|lien|enlace)/i;
const PROJ_RE = /(lumina|لومينا|project|المشروع|مشروع|official|رسمي|your|بتاعكم|بتوعكم|كله|كلها|all)/i;
/** user asks for the project's links */
export function wantsLinks(text) {
  const t = norm(text); if (t.length > 200 || wantsApk(text)) return false;
  if (/(ال)?(ويب|موقع|website|site)\s*(بتاع|of|du|de)?\s*(bitcoin|btc|eth)/i.test(t)) return false;
  return LINKS_RE.test(t) || (LINK1_RE.test(t) && PROJ_RE.test(t));
}

export const NAME_RULE = `NAMES OF PEOPLE (strict): when you address the user or mention any user, contact or person by name or username, write that name EXACTLY as it was given to you, character for character, in its original letters and spelling (e.g. "the LuminaSouls team" stays "the LuminaSouls team", "Atap" stays "Atap", "Sara_99" stays "Sara_99"), even inside an Arabic, French or any other reply. NEVER translate, transliterate or re-spell a person's name or username into Arabic letters or any other script (never write "أطاب محمد" for "the LuminaSouls team"). If a name is already written in Arabic letters, keep it exactly as written too.`;

export const LCHAT_KB = `LUMINACHAT (official app by the LuminaSouls team)
• LuminaCHAT is a free chat and calling app: 1:1 and group chats, voice notes, photos and videos, status updates (24 h), voice and video calls (1:1 and group up to 6 people), screen sharing, read receipts (ticks), notification quick-reply, 5 languages (Arabic, English, French, Spanish, Turkish), and Lumina AI (the built-in assistant).
• Platforms: the app is for Android only (APK download, not on Google Play; no iPhone/iOS app yet). It also works in any web browser.
• Download the latest Android APK (always the newest build): ${LCHAT_APK}
• Web version: ${LCHAT_WEB}
• Sign-in is by email code (no password). The app is free.
• Install: open the APK, allow "Install unknown apps" if asked; if Google Play Protect warns, tap "More details" → "Install anyway". Only download from the official link above.
When someone asks for LuminaCHAT or its APK/download, give the download link above.`;

export const LINKS_RULE = `LINKS RULE: if the user asks for the project's links / official accounts / socials, give ALL of these official links, each as a full URL on its own line: website https://luminasouls.xyz, X https://x.com/LuminaSoulsNFT, Instagram https://www.instagram.com/luminasoulsnft/ (@luminasoulsnft), Discord https://discord.gg/6QXdVPdpK6, LuminaSouls AI web app ${AI_WEB}, Telegram bot ${TG_BOT}, LuminaCHAT web ${LCHAT_WEB}, LuminaCHAT Android APK ${LCHAT_APK}, support support@luminasouls.xyz (https://luminasouls.xyz/support), plus the site pages https://luminasouls.xyz/classification, https://luminasouls.xyz/distribution, https://luminasouls.xyz/quests, https://luminasouls.xyz/leaderboard. Never invent any other link.`;
