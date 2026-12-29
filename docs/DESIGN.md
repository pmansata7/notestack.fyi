# Design — NoteStack

## Design intent

NoteStack should communicate **privacy and calm competence** — local-first trust, minimal fluff, no surveillance-vibes or generic AI purple gradients.

## Protocol for agents

**Discover → Define → Deliver** (`.cursorrules`, `.cursor/rules/ui-design-engine.mdc`). Use `<design_plan>` before substantial UI.

## System constraints

| Area | Convention |
|------|------------|
| **Web** | Vite, React 19, Tailwind 4 (`apps/web`) |
| **Desktop** | Tauri 2 + React (`apps/desktop`) |
| **Brand** | Canva **Notestack Final** lockups under `apps/*/public/brand/`; UI uses `NoteStackLogo` / `NoteStackMark` (PNG assets, not inline SVG) |

## Surfaces

- Marketing pages (`apps/web`)
- Desktop onboarding, recording, notes list, Ollama setup (`apps/desktop`)

## Accessibility and content

- Plain-language privacy claims — accurate, not fear-mongering
- Clear mic permission and storage explanations on desktop
- Readable type and contrast on marketing pages

## When unsure

Match existing components in the app you are editing before new layout patterns.