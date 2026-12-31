---
name: safe-db-migration
description: Create and validate the smallest safe forward-only Supabase migration for ScopeIron. Use for any schema, RLS, grant, or function change.
disable-model-invocation: true
---

# Safe database migration

1. Identify target project/environment and current migration alignment.
2. Inspect local and Production schemas read-only.
3. Preserve Production identifier columns (`estimates.id` and `estimate_items.estimate_id` are `uuid` there, checked 2026-12-31) unless a separately approved data migration exists.
4. Never edit an applied migration. Create a new forward migration.
5. Avoid DROP, retype, rename, generated schema diff application, or bulk privilege changes unless explicitly approved.
6. Add precondition checks and make the migration idempotent when practical.
7. Run `supabase db reset`.
8. Run focused tests, then `npm test`.
9. If Production drift controls execution, restore the Production schema dump into a disposable database and exercise the actual branch there.
10. Run `supabase db push --linked --dry-run`.
11. Stop for human review before any real push.
12. After deployment, verify signature, grants, RLS/security contract, migration history, and affected Production workflow.

Return the standard structured report only.
