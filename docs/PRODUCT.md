# Product — NoteStack

**Live (web):** [notestack.fyi](https://notestack.fyi)

## One line

Privacy-first, local-first meeting notes: record on device, transcribe locally, summarize with **Ollama** — optional Supabase for marketing/auth on the web app only.

## Who it is for

| Persona | Job to be done |
|---------|----------------|
| **Professional** | Capture meetings without sending audio to the cloud by default |
| **Visitor** | Learn about NoteStack on the marketing site |
| **Power user (desktop)** | Run the Tauri macOS app with SQLite + local AI |

## Monorepo

| Path | Product |
|------|---------|
| `apps/web` | Static marketing site (Vite + React) |
| `apps/desktop` | NoteStack desktop — recording, transcripts, Ollama onboarding |

## Core capabilities

- **Local storage** — SQLite + audio in app data (desktop)
- **Local AI** — summaries via Ollama on localhost
- **Marketing** — positioning, download links, optional Supabase-backed features on web

## What we are not

- Not a full cloud notetaker (Meet/Zoom bot) in the MVP sense
- Not requiring an account for core desktop workflows

## Success signals (internal)

- `apps/web` production build green on PRs that touch web
- Desktop `npm run build` green when desktop changes
- Migrations on `main` apply via supabase-migrate workflow

## Related docs

- Root `README.md`, `apps/web/README.md`, `apps/desktop/README.md`
- `docs/PRODUCT.md` (this file) — **Cloud Agent** brief