# Cursor Cloud Agent — Notestack ship workflow

Cloud-only instructions (read with `.cursor/rules/*.mdc`). Uses **GITHUB_TOKEN** / `gh` in Actions; do not add or request new repository secrets for merge.

**Repo setting:** Settings → Actions → General → **Workflow permissions** → **Read and write permissions** (required so auto-ship workflows can label and squash-merge PRs).

NoteStack is **cloud-first**: agents verify on the Cloud VM; production schema ships via GitHub Actions after merge to `main`.

## Grok Build Projects and workers

For large or multi-repo work, use a **Grok Build Project** (shared Agent Store, coordinator + workers):

| Pattern | Use when |
|---------|----------|
| **Coordinator** | Owns plan, user updates, and merge order |
| **Worker** | One branch / PR; read `docs/PRODUCT.md`, `docs/SECURITY.md`, `.cursor/skills/verify/SKILL.md` first |
| **Fan-out** | Same pattern across monorepo apps (`apps/web`, `apps/desktop`) and sibling products |

Delegate implementation; the coordinator reconciles status and ship order. See `docs/AGENT-TOOLS.md`.

## Verify before done

Workers **must** run the verify skill before marking work complete:

`.cursor/skills/verify/SKILL.md` — builds for **web** and **desktop** when those paths change.

## Coordinator prompts (keep high level)

Good coordinator messages:

- **Outcome:** merged PR, marketing site update, desktop feature, or migration committed.
- **Constraints:** monorepo paths; no Prisma; Supabase migrations only via committed files.
- **Evidence:** verify commands for touched apps; link Project store tracker when relevant.

Avoid micromanaging file-level edits — assign workers with `apps/web` or `apps/desktop` context.

## Auto code review and ship

- `.github/workflows/pr-risk-review.yml` (`CURSOR_API_KEY`)
- **Web CI** — `.github/workflows/web-ci.yml` when `apps/web/**` changes
- **`cursor/*` branches** — auto-merge via `.github/workflows/auto-ship-marker.yml` when checks pass
- Weekly hygiene: `.github/workflows/agent-maintenance-routine.yml`

## Repository layout

- Monorepo: marketing site in **`apps/web`** (Vite). Desktop app in **`apps/desktop`** (Tauri 2). Supabase config at repo root; **no Prisma** and no database migrate step on Vercel.

**CI on pull requests:** Changes under **`apps/web/`** (and the web CI workflow file) run **`.github/workflows/web-ci.yml`**, which installs with `npm ci` and runs **`npm run build`** — that is the automated test gate today (`tsc -b` typecheck plus Vite production build). After merge to **`main`**, new files under **`supabase/migrations/`** are applied by **`.github/workflows/supabase-migrate.yml`** (not on Vercel).

## When the user says ship, merge to main, or deploy

1. Create a feature branch from `main` (unless already on one).
2. Implement the change; run the verify skill for touched apps.
3. Commit, push, and open a **pull request** targeting `main`.
4. **Must** add the HTML comment `<!-- auto-ship -->` (exact string) to the PR description when opening or updating the PR (top or bottom), **or** use a **`cursor/*`** head branch. The **Auto-ship marker and merge** workflow adds label **`auto-merge`** and merges when checks pass in the same run — the user should not add labels manually. You may still run `gh pr edit <number> --add-label auto-merge` (or **`ship`**) as a backup; the marker is primary.
5. Optionally enable GitHub auto-merge on the PR when the repo allows it:
   `gh pr merge <number> --auto --squash`
   The **Auto-merge labeled PR** workflow will still squash-merge when checks pass and no review blocks merge.

## Do not merge / do not add `auto-merge` when

- Required PR checks are failing or still pending (workflow waits via `scripts/wait-for-external-pr-checks.sh`).
- The PR risk review bot (or any reviewer) left **CHANGES_REQUESTED**.
- The change is high-risk and the user did not explicitly ask to ship.

## Trivial doc-only changes

If the user explicitly authorizes it and branch protection allows, you may push directly to `main` without a PR. Otherwise use the PR + `<!-- auto-ship -->` marker flow above.

## Production deploy

Merging to `main` triggers **Vercel production** (GitHub integration; builds **`apps/web`** per root `vercel.json`). Vercel does **not** run database migrations.

## Supabase migrations (GitHub Actions)

After merge to `main`, schema changes under **`supabase/migrations/`** are applied by **`.github/workflows/supabase-migrate.yml`** (push when migrations or that workflow change, or manual **workflow_dispatch**). The agent must **commit new migration files** in the PR; do not apply production schema only via the Supabase SQL Editor unless the user explicitly asks.

One-time repo secrets (user configures in GitHub → Settings → Secrets and variables → Actions): **`SUPABASE_ACCESS_TOKEN`**, **`SUPABASE_PROJECT_REF`**, **`SUPABASE_DB_PASSWORD`**. See [`docs/notestack-ship-integration.md`](../docs/notestack-ship-integration.md) for where to create each value.

**`SUPABASE_PROJECT_REF` must be the 20-character Reference ID** from Dashboard → Project Settings → General (lowercase letters only). It is the `<ref>` in `https://<ref>.supabase.co` — **not** the project name and **not** `project_id` in `supabase/config.toml` (e.g. do not use `notestack`).

## PR risk review

Every PR runs `.github/workflows/pr-risk-review.yml` (requires repo secret **`CURSOR_API_KEY`**). Wait for that workflow and other checks before expecting auto-merge to succeed.