---
name: production-audit
description: Perform a read-only QuoteIron Production readiness and security audit. Use before launch and before proposing security remediations.
disable-model-invocation: true
---

# Production audit - read only

Audit and rank findings without modifying settings, code, or database objects:

- RLS coverage and policy quality on exposed schemas
- anon/authenticated/service_role grants
- SECURITY DEFINER functions and pinned empty search_path
- cross-tenant and role/rank exposure
- Realtime publication exposure
- Supabase Security and Performance Advisor findings
- SSL/network restrictions and account MFA status where accessible
- Auth email confirmation, recovery redirect, SMTP presence
- Vercel Production variable presence and environment targeting without printing values
- backup/PITR and recovery capability
- Stripe products/prices/webhook configuration without printing secrets

Return:

VERDICT:
CRITICAL:
HIGH:
MEDIUM:
LOW:
UNVERIFIED:
EVIDENCE:
RECOMMENDED ORDER:

Do not remediate during the audit.
