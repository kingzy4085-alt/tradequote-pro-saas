# Scope Iron Pro: handoff pointer

This file used to hold session-by-session build notes (last substantive version 2026-11-18). Those notes described unpushed work, an older stack and retired offer terms, so they were replaced on 2026-12-20 to stop the next session building from stale facts. The old text remains in git history if it is ever needed.

Read these instead, in order:

1. [STATUS.md](STATUS.md) — current truth: offer, trades, stack, branch/production state, blockers, proof still owed.
2. [README.md](README.md) — setup, architecture, run/test/deploy, doc map.
3. [ROADMAP.md](ROADMAP.md) — now / next / parked and open owner decisions.
4. `AGENTS.md` — the Next.js version warning for coding agents. This repo pins Next.js 15.5.29; read the bundled Next docs before writing code.

Standing rules that survive every handoff:

- `release/v1` is the one source of truth; production is scopeiron.ca. Preview success is never final proof — signed-in proof on production is.
- Offer, exactly: $299 CAD/month for the whole crew, 7-day free trial, no credit card. Four trades (electrical, plumbing, HVAC, general carpenter), Saskatchewan/Alberta first. Faceless and asynchronous; written support at support@scopeiron.ca; never publish a personal email or phone number.
- Email is Brevo. AI is Gemini primary, Groq backup. Checkout adds no sales tax while the business is not GST/PST registered.
- Outreach sending stays off until the own-inbox seed proof passes in production. No scraped or purchased lists. Wipe all proof/test data and verify dashboard zero before any sending to people.
- Do not rewrite git history, force-push, or change repo privacy without an explicit owner decision (contact lists and a possible old provider key are in history; see STATUS.md).
- Database changes are new, re-runnable migration files. Never weaken row level security, auth, permissions or tests to make something pass.
