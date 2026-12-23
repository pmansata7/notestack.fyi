import { useEffect, useState } from 'react'
import { NoteStackLogo } from '../NoteStackLogo'
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion'

/**
 * Animated, illustrative NoteStack window for the hero.
 * Plays a loop: transcript streams in → user types bullets → "Enhance" merges them
 * into structured notes with local AI. Reduced-motion users see the final frame.
 */

const transcript = [
  { at: 1, time: '24:02', who: 'Maya', text: 'Most of the onboarding drop-off is at the Ollama install step.' },
  { at: 3, time: '24:19', who: 'Dev', text: 'We could detect it’s missing and link straight to the download.' },
  { at: 5, time: '24:37', who: 'Maya', text: 'Yes. And pre-select Llama 3.2 on 8 GB machines.' },
  { at: 7, time: '24:55', who: 'Sam', text: 'I can have a build Thursday if design signs off today.' },
  { at: 9, time: '25:12', who: 'Dev', text: 'I’ll write the hardware check. It’s a small change.' },
  { at: 11, time: '25:30', who: 'Maya', text: 'Great — let’s ship it in the 0.2 beta.' },
]

const myNotes = [
  { at: 2, text: 'drop-off @ ollama install' },
  { at: 6, text: 'auto-pick model by RAM' },
  { at: 10, text: 'build thurs?' },
]

const PRESS_AT = 13
const ENHANCED_AT = 16
const LOOP_AT = 30
const FINAL_STEP = 29
const STEP_MS = 650
const START_STEP = 6

export function HeroDemo() {
  const reduced = usePrefersReducedMotion()
  // Start mid-conversation so the first paint already shows a live transcript.
  const [step, setStep] = useState(START_STEP)

  useEffect(() => {
    if (reduced) {
      return
    }
    const id = window.setInterval(() => {
      setStep((s) => (s + 1) % LOOP_AT)
    }, STEP_MS)
    return () => window.clearInterval(id)
  }, [reduced])

  const t = reduced ? FINAL_STEP : step
  const lines = transcript.filter((l) => t >= l.at)
  const notes = myNotes.filter((n) => t >= n.at)
  const typing = t < PRESS_AT
  const enhanceState = t >= ENHANCED_AT ? 'done' : t >= PRESS_AT ? 'pressed' : 'idle'
  const seconds = 25 * 60 + 41 + t
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

  return (
    <figure className="ns-window" aria-label="Illustration of the NoteStack app enhancing meeting notes locally">
      <div className="ns-window-bar">
        <div className="ns-traffic" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div className="ns-window-title">
          <NoteStackLogo height={16} className="ns-window-brand shrink-0" />
          <span className="ns-window-meeting">
            Weekly product sync<span>{clock}</span>
          </span>
        </div>
        <span className="ns-rec">Rec</span>
      </div>

      <div className="ns-window-body" aria-hidden>
        <section className="ns-pane ns-pane-transcript">
          <div className="ns-pane-head">
            <span>Live transcript</span>
            <span>gemma4 · on device</span>
          </div>
          <div className="ns-transcript">
            {lines.map((line) => (
              <div className="ns-line" key={line.time}>
                <time>{line.time}</time>
                <p>
                  <b>{line.who}</b>
                  {line.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="ns-pane ns-pane-notes">
          <div className="ns-pane-head">
            <span>Your notes</span>
            <span>Template · Product sync</span>
          </div>
          <ul className="ns-notes-mine">
            {notes.map((n, i) => (
              <li key={n.text}>
                {n.text}
                {typing && i === notes.length - 1 ? <span className="ns-caret" /> : null}
              </li>
            ))}
            {notes.length === 0 ? (
              <li className="text-[var(--color-ns-text-muted)]">
                <span className="ns-caret" />
              </li>
            ) : null}
          </ul>

          <div className="ns-enhance-row">
            <span className="ns-enhance-btn" data-state={enhanceState}>
              <SparkIcon />
              {enhanceState === 'done' ? 'Enhanced' : 'Enhance notes'}
            </span>
            <span className="ns-enhance-status">
              {enhanceState === 'pressed' ? (
                <span className="ns-shimmer">Merging with transcript · llama3.2</span>
              ) : enhanceState === 'done' ? (
                'llama3.2 · 2.4s · localhost'
              ) : (
                'Runs on your Mac'
              )}
            </span>
          </div>

          {enhanceState === 'done' ? (
            <div className="ns-enhanced">
              <h4>Decisions</h4>
              <ul>
                <li style={{ animationDelay: '0ms' }}>
                  <span className="ns-bullet-dot" />
                  <span>
                    <strong>Detect missing Ollama</strong> and link straight to the download.
                  </span>
                </li>
                <li style={{ animationDelay: '90ms' }}>
                  <span className="ns-bullet-dot" />
                  <span>
                    <strong>Pre-select Llama 3.2</strong> on 8 GB Macs.
                  </span>
                </li>
              </ul>
              <h4>Action items</h4>
              <ul>
                <li style={{ animationDelay: '180ms' }}>
                  <span className="ns-check" />
                  <span>
                    <strong>Dev</strong> — hardware check for the model picker
                  </span>
                </li>
                <li style={{ animationDelay: '270ms' }}>
                  <span className="ns-check" />
                  <span>
                    <strong>Sam</strong> — beta build by Thursday, pending design sign-off
                  </span>
                </li>
                <li style={{ animationDelay: '360ms' }}>
                  <span className="ns-check" />
                  <span>
                    <strong>Maya</strong> — slot into the 0.2 beta
                  </span>
                </li>
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      <figcaption className="ns-window-status">
        <span className="ns-status-ok">Ollama · 127.0.0.1:11434</span>
        <span>
          Uploaded <strong>0 B</strong>
        </span>
        <span className="hidden sm:inline">~/Library/Application Support/NoteStack</span>
      </figcaption>
    </figure>
  )
}

function SparkIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4L12 2z" />
    </svg>
  )
}
