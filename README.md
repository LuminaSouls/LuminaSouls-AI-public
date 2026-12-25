# LuminaSouls AI — original source (unchanged)
Exact source of the live Cloudflare Worker `luminasouls-ai` as deployed on 2026-11-08. Nothing modified: persona, jokes, replies, UI, Gemini and fallback are exactly as live.
Secrets (GEMINI_API_KEY, RESEND_API_KEY, TG_SECRET, VIP_USERS, XBOTS_KEY) are not in this repo; they stay in Cloudflare.
Deploy: `npx wrangler deploy`.

## Branch router-v1 (staging, not live yet)
- `src/router.js`: Smart AI Router. Gemini and the original persona (kb.js, unchanged) stay the brain and voice. Open models on Cloudflare Workers AI (Qwen2.5 Coder, gpt-oss 120B, DeepSeek R1 Distill, Qwen3, Llama 3.3/4/3.1) work as hidden experts for code, math, deep questions and documents, and as a last fallback after Gemini and the existing backup. Routing is server-side only; model names are never sent to the app. Free daily allowance capped at 8,000 of 10,000 neurons.
- New endpoints: `/api/stt` (voice to text), `/api/doc` (PDF, Word, Excel, text and code files to text), `/api/admin/router-stats` (owner only: engine calls, errors, latency, cost; no user content).
- `public/index.html`: same interface, plus a mic button and file attachments on the + button.
- `android/`: Android shell of the same LuminaSouls AI web app (package xyz.luminasouls.ai), built by GitHub Actions.
- Rollback: the previous version `56595474` stays deployed at 100% until approved.


## Public edition
This is the public, sanitized edition of LuminaSouls AI. Personal email addresses and infrastructure identifiers have been removed; configure your own values in `wrangler.toml` and set secrets with `wrangler secret put` (never commit them). Binary image assets are omitted from this edition.
