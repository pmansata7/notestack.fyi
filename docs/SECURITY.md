# Security — NoteStack

Threat model for engineering and **Cloud Agents**. Not a formal audit.

## Assets

| Asset | Location | Sensitivity |
|-------|----------|-------------|
| Meeting audio, transcripts, notes | Local SQLite + filesystem (desktop) | High — user content |
| Marketing auth data (if enabled) | Supabase | Medium |
| Supabase keys in web client | `VITE_*` publishable keys only | Low if anon-scoped |

## Trust boundaries

1. **Desktop** — data stays on device unless user opts into future sync features
2. **Web** — public marketing; any auth is separate from desktop local store
3. **Cloud Agent** — commit `supabase/migrations/` only; production apply via GitHub Actions
4. **Ollama** — localhost trust; do not send meeting content to third-party APIs without explicit product decision

## Primary risks

| Threat | Mitigation |
|--------|------------|
| Secret leakage in PRs | No service role keys in repo |
| Overbroad Supabase RLS | Review policies when adding web auth |
| Desktop path traversal / unsafe FS ops | Validate paths in Tauri commands |
| Misleading privacy copy | Align marketing with actual data flows |

## Agent guardrails

- Do not instruct users to paste production DB passwords into chat
- Schema: committed migrations only for production
- Desktop Rust changes: audit command surface for new permissions

## Reporting

Contact the repository owner privately for security issues.

## Related

- `docs/notestack-ship-integration.md`, `docs/supabase-heartbeat.md`