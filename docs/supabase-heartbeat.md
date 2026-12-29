# Supabase free-tier heartbeat

Supabase **pauses** projects on the free plan after about **7 days without sufficient database activity** (not merely API-gateway traffic). See [Supabase: Project pausing](https://supabase.com/docs/guides/platform/free-project-pausing).

A scheduled GitHub Action (`.github/workflows/supabase-heartbeat.yml`) runs **twice daily** (02:00 and 14:00 UTC) and calls PostgREST RPC `infrastructure_heartbeat_touch`, which **inserts and deletes** one row in `public.infrastructure_heartbeat` (see `supabase/migrations/20261129180000_infrastructure_heartbeat.sql`). That produces real write activity without leaving data behind. The workflow **fails unless the RPC returns HTTP 204** (retries up to three times on 5xx or network errors). Failed runs show up as red in the Actions tab.

**Do not use `GET /auth/v1/health` alone** for keepalive: it returns HTTP 200 without touching your database, so scheduled jobs can stay green while the project still pauses.

## One-time setup (repository owner)

1. Open [Supabase Dashboard](https://supabase.com/dashboard/project/_/settings/api) → **Project Settings** → **API**.
2. Copy the **Project URL** and the **publishable** key (`sb_publishable_…`) or **legacy anon public** key from the same page (not the service role key).
3. In GitHub → **pmansata7/notestack.fyi** → **Settings** → **Secrets and variables** → **Actions**, add:

   | Secret | Value |
   |--------|--------|
   | `SUPABASE_URL` | `https://YOUR_PROJECT_REF.supabase.co` — **same project** as Vercel `VITE_SUPABASE_URL` and Actions `SUPABASE_PROJECT_REF` |
   | `SUPABASE_ANON_KEY` | publishable or legacy anon key from step 2 — **same key** as Vercel `VITE_SUPABASE_ANON_KEY` |

4. **Actions** → **Supabase heartbeat** → **Run workflow** once to confirm a green run (log should show `target host: <your-ref>.supabase.co` and `→ HTTP 204` on the RPC), then rely on the twice-daily schedule (02:00 and 14:00 UTC).

**Note:** On some free private repos, GitHub may throttle or disable scheduled workflows after long repo inactivity. If the schedule stops firing, use **Run workflow** manually or upgrade the repo’s GitHub plan.

## Alternative: Supabase Pro

Upgrading the project to **Supabase Pro** avoids pause-for-inactivity (see Supabase billing email / [billing docs](billing.md)). The heartbeat workflow is unnecessary on Pro but harmless if left enabled.

## Monitoring and alerts

### GitHub notifications

In GitHub → **Settings** → **Notifications**, enable alerts for **Actions** workflow failures on repositories you watch (email and/or web). That complements the automation below when a heartbeat run fails.

### Failure issues

Workflow `.github/workflows/supabase-heartbeat-alert.yml` runs when **Supabase heartbeat** or **Supabase heartbeat weekly audit** completes with `failure`. It opens or updates a GitHub issue labeled `supabase-heartbeat` (title includes the repository name and date) and links the failed Actions run.

### Weekly audit

Workflow `.github/workflows/supabase-heartbeat-weekly-audit.yml` runs **Mondays at 16:00 UTC**. It inspects the last 50 **Supabase heartbeat** runs and **fails** if any UTC calendar day in the **last 7 completed UTC days** (excluding the current UTC day) had zero successful runs (scheduled and manual dispatches count the same). A failed audit can trigger the alert workflow above.

### Vercel cron (second pinger)

Where the app deploys on Vercel with a server route, a second schedule hits the same PostgREST RPC offset from GitHub Actions (**11:30** and **23:30 UTC** vs **02:00** and **14:00 UTC** on GHA).

- Set **`CRON_SECRET`** in the Vercel project (generate a long random string; do not commit it).
- Set **`SUPABASE_URL`** and **`SUPABASE_ANON_KEY`** on Vercel if not already present (may reuse `NEXT_PUBLIC_*` vars on Next.js apps via fallback in the route).
- Vercel invokes the cron path with `Authorization: Bearer <CRON_SECRET>`.

Static Vite-only deploys without a serverless API **rely on GitHub Actions only** (documented in the hardening report for that repo).
**This repo:** static Vite on Vercel — **no** server cron route. Use GitHub Actions heartbeats only.
