---
name: release-gate
description: Run ScopeIron's final release checks and return a concise GO or NO-GO verdict. Use before commits, deployments, or declaring the app sellable.
disable-model-invocation: true
---

# Release gate

Work read-only until a defect is proven.

1. Report repository path, branch, and commit SHA.
2. Run `git status --short`; never clean or bulk-stage.
3. Run `supabase migration list --linked` and report divergence.
4. Run `npm test`; preserve the exact summary.
5. If database changes exist, require clean replay and focused tests.
6. Run a Production dry-run and require the migration list to contain only expected files.
7. Run public, authenticated, and direct API smoke checks appropriate to the change.
8. Return only:

VERDICT: GO or NO-GO
BLOCKERS:
EVIDENCE:
FILES TO COMMIT:
PRODUCTION IMPACT:
NEXT ACTION:

Never deploy automatically. A human approves every Production write.
