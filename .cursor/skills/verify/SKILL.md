---
name: verify
description: >-
  Run repo-specific verification before marking Cloud Agent work done on
  notestack.fyi. Covers apps/web and apps/desktop builds when those paths
  change. Agents must follow this checklist unless the task is docs-only.
---

# Verify (notestack.fyi)

Monorepo: **`apps/web`** (marketing / Vercel) and **`apps/desktop`** (Tauri macOS app).

Run relevant steps **before** marking work complete.

## Environment

- Each app has its own `package.json`; run `npm ci` inside the app directory you changed.
- Supabase migrations: commit under `supabase/migrations/`; never apply production from the agent VM.

## apps/web (marketing site)

When `apps/web/**` or root Vercel config changes:

```bash
cd apps/web
npm ci
npm run build
```

This matches **`.github/workflows/web-ci.yml`** (`tsc -b` + Vite build).

Optional local preview: `npm run dev` in `apps/web`.

## apps/desktop (Tauri)

When `apps/desktop/**` or Tauri config changes:

```bash
cd apps/desktop
npm ci
npm run build
```

Full `tauri build` / signing is not required on every PR unless you changed release packaging; use `npm run build` (TypeScript + Vite) as the CI-equivalent compile gate on the VM.

For Rust-only changes under `apps/desktop/src-tauri/`, run `npm run tauri build` when the VM has macOS Rust toolchain (Cloud Linux agents may only validate frontend + `cargo check` if you add a script — default to `npm run build` for TS/React).

## Both apps

If the PR touches both trees, run both sections above.

## Ship gate

- Web changes: wait for **web-ci** on the PR.
- **`cursor/*`** or `<!-- auto-ship -->` per `.cursor/CLOUD.md`.
- PR risk review when shipping.

## When to stop early

- **Docs-only** under `docs/` or `.cursor/`: self-review unless build config changed.
- Root-only Supabase config with no app code: verify migration SQL syntax and committed files.