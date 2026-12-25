// Email + password auth with emailed 6-digit code. Storage: SQLite Durable Object.
import { DurableObject } from 'cloudflare:workers';

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
async function sha(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function pbkdf2(pass, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 20000 }, k, 256));
}
const DAY = 86400000;
const TG_PUB = 'e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d';
const unhex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
// Telegram Mini App initData, verified with Telegram's Ed25519 public key (no bot token needed).
async function tgVerify(initData, botId) {
  const p = new URLSearchParams(initData || '');
  const sig = p.get('signature'); if (!sig) return null;
  const pairs = [...p.entries()].filter(([k]) => k !== 'hash' && k !== 'signature').sort(([a], [b]) => a < b ? -1 : 1);
  const dcs = botId + ':WebAppData\n' + pairs.map(([k, v]) => k + '=' + v).join('\n');
  const key = await crypto.subtle.importKey('raw', unhex(TG_PUB), { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'Ed25519' }, key, b64u(sig), enc.encode(dcs)))) return null;
  if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 86400) return null;
  try { return JSON.parse(p.get('user') || 'null'); } catch { return null; }
}

export class AuthStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY, salt TEXT, hash TEXT, verified INTEGER DEFAULT 0, created INTEGER);
      CREATE TABLE IF NOT EXISTS codes(email TEXT PRIMARY KEY, code TEXT, expires INTEGER, tries INTEGER DEFAULT 0, sent INTEGER);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, email TEXT, expires INTEGER);
      CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);`);
  }
  kvGet(k) { const r = this.one('SELECT v FROM kv WHERE k=?', k); return r ? r.v : null; }
  kvSet(k, v) { this.sql.exec('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v); return true; }
  kvList(prefix) { return this.sql.exec('SELECT k, v FROM kv WHERE k LIKE ? LIMIT 500', prefix + '%').toArray(); }
  one(q, ...a) { const r = this.sql.exec(q, ...a).toArray(); return r[0] || null; }

  async newCode(email) {
    const c = this.one('SELECT sent FROM codes WHERE email=?', email);
    if (c && Date.now() - c.sent < 60000) return { error: 'wait' };
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    this.sql.exec('INSERT OR REPLACE INTO codes(email,code,expires,tries,sent) VALUES(?,?,?,0,?)', email, await sha(code), Date.now() + 10 * 60000, Date.now());
    return { code };
  }
  async register(email, password) {
    const u = this.one('SELECT verified FROM users WHERE email=?', email);
    if (u && u.verified) return { error: 'exists' };
    const salt = rand(16);
    this.sql.exec('INSERT OR REPLACE INTO users(email,salt,hash,verified,created) VALUES(?,?,?,0,?)', email, salt, await pbkdf2(password, salt), Date.now());
    return this.newCode(email);
  }
  async verify(email, code) {
    const c = this.one('SELECT * FROM codes WHERE email=?', email);
    if (!c) return { error: 'no_code' };
    if (c.expires < Date.now()) return { error: 'expired' };
    if (c.tries >= 5) return { error: 'too_many' };
    if (c.code !== await sha(String(code).trim())) { this.sql.exec('UPDATE codes SET tries=tries+1 WHERE email=?', email); return { error: 'wrong_code' }; }
    this.sql.exec('DELETE FROM codes WHERE email=?', email);
    this.sql.exec('UPDATE users SET verified=1 WHERE email=?', email);
    return this.session(email);
  }
  session(email) {
    const token = rand(32);
    this.sql.exec('INSERT INTO sessions(token,email,expires) VALUES(?,?,?)', token, email, Date.now() + 30 * DAY);
    return { token, email };
  }
  async login(email, password) {
    const u = this.one('SELECT * FROM users WHERE email=?', email);
    if (!u || u.hash !== await pbkdf2(password, u.salt)) return { error: 'bad_login' };
    if (!u.verified) { const r = await this.newCode(email); return { error: 'unverified', code: r.code }; }
    return this.session(email);
  }
  async resend(email) {
    const u = this.one('SELECT verified FROM users WHERE email=?', email);
    if (!u || u.verified) return { error: 'no_pending' };
    return this.newCode(email);
  }
  async forgot(email) {
    const u = this.one('SELECT email FROM users WHERE email=?', email);
    if (!u) return { error: 'no_account' };
    return this.newCode(email);
  }
  async reset(email, code, password) {
    const v = await this.verify(email, code);
    if (v.error) return v;
    const salt = rand(16);
    this.sql.exec('UPDATE users SET salt=?, hash=? WHERE email=?', salt, await pbkdf2(password, salt), email);
    this.sql.exec('DELETE FROM sessions WHERE email=? AND token<>?', email, v.token);
    return v;
  }
  me(token) {
    const s = this.one('SELECT email,expires FROM sessions WHERE token=?', token || '');
    if (!s || s.expires < Date.now()) return { error: 'no_session' };
    return { email: s.email };
  }
  logout(token) { this.sql.exec('DELETE FROM sessions WHERE token=?', token || ''); return { ok: true }; }
  deleteAccount(token) {
    const s = this.one('SELECT email,expires FROM sessions WHERE token=?', token || '');
    if (!s || s.expires < Date.now()) return { error: 'no_session' };
    for (const t of ['sessions', 'codes', 'users']) this.sql.exec(`DELETE FROM ${t} WHERE email=?`, s.email);
    return { ok: true, deleted: s.email };
  }
}

async function sendCode(env, email, code, ar) {
  if (!env.RESEND_API_KEY) throw new Error('email_not_configured');
  const from = env.MAIL_FROM || 'LuminaSouls AI <no-reply@ai.luminasouls.xyz>';
  const subject = ar ? `كود التفعيل: ${code}` : `Your LuminaSouls AI code: ${code}`;
  const html = `<div style="font-family:Arial,sans-serif;background:#0b0a24;color:#eef0ff;padding:28px;border-radius:16px;max-width:480px;margin:auto;text-align:center">
<h2 style="color:#f2c86b;margin:0 0 8px">LuminaSouls AI</h2>
<p style="color:#a9a6d4">${ar ? 'كود تفعيل حسابك:' : 'Your verification code:'}</p>
<div style="font-size:34px;letter-spacing:8px;font-weight:bold;color:#8ff3ff;margin:16px 0">${code}</div>
<p style="color:#a9a6d4;font-size:13px">${ar ? 'الكود صالح لمدة 10 دقايق. لو مش انت اللي طلبته تجاهل الرسالة.' : 'Valid for 10 minutes. If you did not request it, ignore this email.'}</p></div>`;
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to: [email], subject, html, text: `${subject}` }) });
  if (!r.ok) throw new Error('send_failed ' + r.status + ' ' + (await r.text()).slice(0, 160));
}

const emailOk = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);

export async function handleAuth(req, env, url, json, cors) {
  const stub = env.AUTH.get(env.AUTH.idFromName('main'));
  const path = url.pathname.replace('/api/auth/', '');
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (path === 'me') return json(await stub.me(token), 200, cors);
  if (path === 'logout') return json(await stub.logout(token), 200, cors);
  if (path === 'delete' && req.method === 'POST') return json(await stub.deleteAccount(token), 200, cors);
  const b = await req.json().catch(() => ({}));
  if (path === 'telegram') {
    const u = await tgVerify(String(b.initData || ''), env.TG_BOT_ID || '9173679265').catch(() => null);
    if (!u || !u.id) return json({ error: 'bad_telegram' }, 401, cors);
    return json({ ...(await stub.session('tg' + u.id + '@telegram')), name: u.username ? '@' + u.username : (u.first_name || '') }, 200, cors);
  }
  const email = String(b.email || '').trim().toLowerCase();
  const ar = b.lang === 'ar';
  if (!emailOk(email)) return json({ error: 'bad_email' }, 400, cors);
  let out;
  if (path === 'register') {
    if (String(b.password || '').length < 8) return json({ error: 'weak_password' }, 400, cors);
    out = await stub.register(email, String(b.password));
  } else if (path === 'login') out = await stub.login(email, String(b.password || ''));
  else if (path === 'resend') out = await stub.resend(email);
  else if (path === 'forgot') out = await stub.forgot(email);
  else if (path === 'reset') {
    if (String(b.password || '').length < 8) return json({ error: 'weak_password' }, 400, cors);
    return json(await stub.reset(email, b.code, String(b.password)), 200, cors);
  }
  else if (path === 'verify') return json(await stub.verify(email, b.code), 200, cors);
  else return json({ error: 'not_found' }, 404, cors);
  if (out.code) {
    try { await sendCode(env, email, out.code, ar); } catch (e) { return json({ error: 'email_failed', detail: String(e.message).slice(0, 200) }, 502, cors); }
    const err = out.error; out = err ? { error: err, sent: true } : { sent: true };
  }
  return json(out, 200, cors);
}

export async function sessionEmail(req, env) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const r = await env.AUTH.get(env.AUTH.idFromName('main')).me(token);
  return r.email || null;
}
