# Desktop feature parity map (Granola & Fireflies)

NoteStack implements local-first equivalents of modern AI meeting notepad workflows using local SQLite storage and Ollama on `localhost:11434`.

## Granola Desktop parity

| Capability | NoteStack |
| --- | --- |
| AI notepad, no meeting bot | **Record note** & **Blank note → Record** flow (no bot joins calls) |
| Split live transcript + notepad | **Split view** (live on-device transcript alongside your shorthand bullets) |
| Manual notes + Enhance | **Enhance notes** merges your bullets + transcript using built-in or custom templates |
| Segmented Enhanced / My Notes / Transcript | Instant switcher (`Split view` · `Enhanced` · `My notes` · `Transcript`) |
| Folders / Lists | **Folders** in sidebar with color badges, filtering, and per-note folder selector |
| Custom Meeting Templates | **Templates** studio (9 built-in outlines + create/remove custom section outlines) |
| Reusable AI Recipes | **Recipes** chips inside every meeting (follow-up email, Slack recap, decisions, objections, coaching + custom recipes) |
| Inline per-meeting Ask | **Ask dock** at the bottom of every meeting with multi-turn Q&A and one-click copy |
| Ask across meetings & folders | **Ask** tab with multi-turn chat scoped to all meetings or any specific folder |
| Interactive Action Items | Extracted on enhance with persistent checkboxes in both the note and **Tasks** view |
| Attendees & context | Attendee initials avatars, inline editor, full-text search by attendee, calendar pre-fill |
| Calendar & Meeting Briefs | Google Calendar OAuth sync, **Coming up** sidebar strip, meeting prompts, and pre-call **Briefs** |
| Glance at past notes mid-call | **Glance** selector in live recording toolbar |
| Quick Command Palette | `⌘K` switcher for meetings, folders, recording, and navigation |
| Delete audio, keep text | Per-note **Delete audio** action + automatic setting in Preferences |
| Connectors & Export | Slack, Notion, Zapier (manual + auto-post on enhance), Copy Markdown, and **Save `.md` file** |
| Private by default | Local SQLite + Ollama on `localhost`, live bottom status bar confirming `0 B` uploaded |

## Additional capabilities

- **Live Assist floating pane** with mid-call skills (`/catch-up`, `/summarize`, `/action-items`, `/follow-up-questions`)
- **Daily Digest** rolling up highlights, decisions, and action items
- **Voice Dictation** (hold-to-dictate to clipboard)
- **Trash & Restore** with safe soft-delete before permanent purge

## Roadmap

- Native macOS ScreenCaptureKit / Windows loopback system-audio capture
- Microsoft Calendar OAuth
- Standalone always-on-top floating window
- Acoustic speaker diarization (currently local LLM turn labeling)
