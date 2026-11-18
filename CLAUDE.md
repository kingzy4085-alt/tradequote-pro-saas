# TradeQuote PRO - Project Rules (Ingzys Automation)
- Stack: Next.js 14 (App Router), TypeScript, Tailwind CSS, Supabase (Postgres + Auth + RLS), Stripe, Anthropic Claude API.
- Domain: B2B SaaS for electrical & industrial shutdown contractors (tradequotepro.com). Tiers: Solo ($49/mo CAD), Shop/Crew ($99/mo CAD).
- Core Modules: Quote Pipeline & Assemblies, Client Portal, Timecards, Change Orders, Daily/Tailgate/LOTO Safety Logs, WCB Tracking, AI CEC Assistant.
- Efficiency Rules:
  1. Read only target files; never scan node_modules, .next, or full directory trees unless asked.
  2. Preserve Supabase RLS policies and .env.local keys (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, STRIPE_SECRET_KEY).
  3. Verify TypeScript/imports with npm run build before finishing multi-file edits for Vercel.
