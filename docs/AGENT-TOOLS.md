# Agent tools (Cloud Agents)

NoteStack monorepo on Cursor Cloud Agents.

## MCP namespaces (typical)

| Namespace | Use |
|-----------|-----|
| **cursor-github** | PRs, CI, search in `pmansata7/notestack.fyi` |
| **Supabase** | Connected project introspection; migrations still via CI |

## Repo skills and rules

| Path | Purpose |
|------|---------|
| `.cursor/skills/verify/SKILL.md` | Web + desktop verify |
| `.cursor/rules/git-workflow.mdc` | Branches, auto-ship marker |
| `.cursor/CLOUD.md` | Ship, workers, migrations |
| `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/SECURITY.md` | Worker context |

## GitHub Actions

- `GITHUB_TOKEN` — auto-ship, web-ci, maintenance routine
- Supabase migrate secrets — see `docs/notestack-ship-integration.md`
- `CURSOR_API_KEY` — PR risk review