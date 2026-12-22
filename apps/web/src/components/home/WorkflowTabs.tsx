import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

type Phase = {
  phase: string
  title: string
  body: string
  vignette: ReactNode
}

const phases: Phase[] = [
  {
    phase: 'Before',
    title: 'Walk in prepared',
    body: 'Calendar sync shows what’s next. A brief pulls context from your past notes with the same people — what you agreed, what’s still open.',
    vignette: <BriefVignette />,
  },
  {
    phase: 'During',
    title: 'Stay in the conversation',
    body: 'Jot the few bullets that matter. NoteStack transcribes in the background, and Live Assist floats over your call when you need it.',
    vignette: <LiveVignette />,
  },
  {
    phase: 'After',
    title: 'Admin, already done',
    body: 'Hit stop and your notes, summary, and tasks are waiting. Ask questions across every meeting you’ve ever recorded.',
    vignette: <AfterVignette />,
  },
]

export function WorkflowTabs() {
  const [active, setActive] = useState(0)
  const baseId = useId()
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }
    let next: number | null = null
    if (e.key in keys) {
      next = (active + keys[e.key] + phases.length) % phases.length
    } else if (e.key === 'Home') {
      next = 0
    } else if (e.key === 'End') {
      next = phases.length - 1
    }
    if (next !== null) {
      e.preventDefault()
      setActive(next)
      tabRefs.current[next]?.focus()
    }
  }

  const current = phases[active]

  return (
    <div className="ns-tabs">
      <div role="tablist" aria-label="Meeting phases" aria-orientation="vertical" className="ns-tablist" onKeyDown={onKeyDown}>
        {phases.map((p, i) => (
          <button
            key={p.phase}
            ref={(el) => {
              tabRefs.current[i] = el
            }}
            id={`${baseId}-tab-${i}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls={`${baseId}-panel`}
            tabIndex={i === active ? 0 : -1}
            className="ns-tab"
            onClick={() => setActive(i)}
          >
            <span className="ns-tab-top">
              <span className="ns-tab-phase">{p.phase}</span>
              <span className="ns-tab-title">{p.title}</span>
            </span>
            <span className="ns-tab-body">
              <span className="block">
                <span className="ns-tab-desc">{p.body}</span>
              </span>
            </span>
          </button>
        ))}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${active}`}
        className="ns-vignette"
        key={current.phase}
      >
        {current.vignette}
      </div>
    </div>
  )
}

function BriefVignette() {
  return (
    <>
      <div className="ns-vignette-head">
        <span>Meeting brief</span>
        <span>In 10 min · Google Calendar</span>
      </div>
      <div className="ns-vignette-body">
        <h3 className="ns-vignette-title">Acme renewal call</h3>
        <p className="ns-vignette-sub">Thu 2:00 PM · 3 attendees · 4 past meetings</p>
        <div className="ns-avatars" aria-hidden>
          <span className="ns-avatar" style={{ background: '#e9d8c4' }}>JL</span>
          <span className="ns-avatar" style={{ background: '#cfe3da' }}>RK</span>
          <span className="ns-avatar" style={{ background: '#e3dccb' }}>AM</span>
        </div>
        <div className="ns-vgroup">
          <h4>Last time you agreed</h4>
          <ul>
            <li>
              <span className="ns-bullet-dot" />
              <span>
                <strong>Pilot expands to 3 teams</strong> if security review clears by end of month.
              </span>
            </li>
            <li>
              <span className="ns-bullet-dot" />
              <span>Jordan wanted SSO pricing in writing.</span>
            </li>
          </ul>
        </div>
        <div className="ns-vgroup">
          <h4>Still open</h4>
          <ul>
            <li>
              <span className="ns-check" />
              <span>Send the SOC 2 summary (you, 9 days ago)</span>
            </li>
          </ul>
        </div>
      </div>
    </>
  )
}

function LiveVignette() {
  return (
    <>
      <div className="ns-vignette-head">
        <span className="ns-rec">Live Assist</span>
        <span>Floating pane</span>
      </div>
      <div className="ns-vignette-body">
        <h3 className="ns-vignette-title">Design review</h3>
        <p className="ns-vignette-sub">Recording 12:47 · transcribing in ~10s chunks on device</p>
        <div className="ns-vgroup">
          <h4>Transcript</h4>
          <ul className="ns-mono" style={{ fontSize: '0.8125rem' }}>
            <li>
              <span className="text-[var(--color-ns-text-muted)]">12:31</span>
              <span>
                <strong className="ns-mono">Priya</strong> the empty state needs a real example
              </span>
            </li>
            <li>
              <span className="text-[var(--color-ns-text-muted)]">12:40</span>
              <span>
                <strong className="ns-mono">Leo</strong> agreed, and drop the second CTA
              </span>
            </li>
          </ul>
        </div>
        <div className="ns-vgroup">
          <h4>Your notes</h4>
          <ul>
            <li>
              <span className="ns-bullet-dot" />
              <span>empty state → real example</span>
            </li>
            <li>
              <span className="ns-bullet-dot" />
              <span>
                one CTA only<span className="ns-caret" />
              </span>
            </li>
          </ul>
        </div>
        <div className="ns-ask">
          <span>Ask: “What did we decide about onboarding?”</span>
          <kbd>↵</kbd>
        </div>
      </div>
    </>
  )
}

function AfterVignette() {
  return (
    <>
      <div className="ns-vignette-head">
        <span>Summary ready</span>
        <span>llama3.2 · local</span>
      </div>
      <div className="ns-vignette-body">
        <h3 className="ns-vignette-title">Q3 planning</h3>
        <p className="ns-vignette-sub">42 min · 5 decisions · 4 tasks</p>
        <div className="ns-vgroup">
          <h4>Summary</h4>
          <ul>
            <li>
              <span className="ns-bullet-dot" />
              <span>
                <strong>Finance and ops only</strong> this quarter; SMB campaigns paused until the ICP doc ships.
              </span>
            </li>
          </ul>
        </div>
        <div className="ns-vgroup">
          <h4>Tasks</h4>
          <ul>
            <li>
              <span className="ns-check" />
              <span>
                <strong>Rob</strong> — business case template by Tuesday
              </span>
            </li>
            <li>
              <span className="ns-check" />
              <span>
                <strong>You</strong> — share proof points with CS
              </span>
            </li>
          </ul>
        </div>
        <div className="ns-ask">
          <span>Export as Markdown · Post to Slack · Send to Notion</span>
        </div>
      </div>
    </>
  )
}
