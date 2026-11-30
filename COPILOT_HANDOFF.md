The repository is C:\Users\kylei\scopeiron-pro-reconcile.

Read COPILOT_HANDOFF.md completely before doing anything.

Continue from the FIRST ACTION FOR COPILOT CODE section.

Start read-only:
git status --short
git branch --show-current
supabase migration list --linked

Then continue the local validation plan with supabase db reset.

Do not run supabase db push.
Do not modify Production yet.
Do not execute generated schema-diff files.
Do not use git reset --hard, git clean, or git add .
Preserve all existing data and untracked files.
