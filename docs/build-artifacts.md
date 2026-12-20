# Build artifacts in git: the `.next-test/` backlog and its cleanup

## What happened

At `release/v1` tip `acb856d`, **967 of 1,743 tracked files (~223 MB)** are
`.next-test/` — output of a local Next.js build run with an alternate
`distDir`. It got committed because `.gitignore` covered `/.next/` only,
even though `.vercelignore` already excluded `.next-*` from deploys (so
production was never affected; clones, diffs, and repo size are).

`.gitignore` now ignores `/.next-*/`, `/.next-test/`, `/test-results/`, and
`/playwright-report/` alongside the existing `/.next/`, `/out/`, `/build`,
and `/coverage`, and `tests/gitignore-guards.test.ts` pins those rules.

**Ignore rules do not untrack files that are already committed.** The 967
`.next-test/` files remain tracked until the cleanup below runs. It cannot
be done through the GitHub snapshot-push procedure (snapshot commits cannot
delete tracked files), so it needs a real git client — and Kyle's explicit
approval, since it is a large deletion commit.

## Cleanup PR steps (real git client, Kyle approval first)

1. **Checkpoint first.** From a full clone, make a bundle backup and verify
   it before touching anything:

   ```sh
   git clone https://github.com/kingzy4085-alt/tradequote-pro-saas.git
   cd tradequote-pro-saas
   git checkout release/v1
   git bundle create ../scope-iron-pre-artifact-cleanup.bundle --all
   git bundle verify ../scope-iron-pre-artifact-cleanup.bundle
   ```

   Keep the bundle with the other locked checkpoints
   (`C:\ScopeIron-Locked\` on Kyle's laptop).

2. **Confirm the ignore rules are in place** (this lane's `.gitignore`
   change merged, or cherry-picked onto the cleanup branch) — otherwise
   the next local test build re-adds everything.

3. **Untrack the artifacts** (keeps the local files on disk, removes them
   from the index only):

   ```sh
   git checkout -b chore/untrack-next-test release/v1
   git rm -r --cached .next-test
   git status --short | head   # ~967 deletions, nothing else
   ```

   If any other artifact dirs have been tracked by then, repeat
   `git rm -r --cached <dir>` for each path the guard test names.

4. **Verify the build without the tracked artifacts:**

   ```sh
   rm -rf .next-test           # prove nothing reads the committed copy
   npm ci
   npm run build               # must pass from source alone
   npx vitest run tests/gitignore-guards.test.ts
   git status --short          # clean: build output is now ignored
   ```

5. **Commit and open the PR** against `release/v1`, stating the file
   count/size removed and that production is unaffected (`.vercelignore`
   already excluded `.next-*`):

   ```sh
   git add -A
   git commit -m "chore: untrack .next-test build artifacts (967 files, ~223 MB)"
   git push -u origin chore/untrack-next-test
   ```

6. **After merge:** the working tree shrinks by ~223 MB. History still
   contains the artifacts in old commits, so clone size only improves for
   shallow clones. Rewriting history (`git filter-repo`) to purge them
   from all branches is a **separate** decision needing Kyle's separate
   approval — it rewrites every branch and invalidates open PRs, so do
   not bundle it with this cleanup.

## Guard

`tests/gitignore-guards.test.ts` pins the required `.gitignore` rules,
checks a fixture list of artifact paths is ignored (and source paths are
not), and fails if any artifact-shaped path beyond the known `.next-test/`
backlog becomes tracked. After the cleanup PR merges, tighten that test:
drop the `.next-test/` exemption so the backlog can never return.
