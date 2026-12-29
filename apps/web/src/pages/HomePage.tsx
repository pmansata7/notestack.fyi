import { DownloadButton } from '../components/DownloadButton'
import { NoteStackLogo } from '../components/NoteStackLogo'
import { HeroDemo } from '../components/home/HeroDemo'
import { Reveal } from '../components/home/Reveal'
import { WorkflowTabs } from '../components/home/WorkflowTabs'

const networkLog = [
  { method: 'POST', target: '127.0.0.1:11434/api/generate', meta: 'gemma4 · 200' },
  { method: 'WRITE', target: '~/…/NoteStack/recordings/0f3a.webm', meta: '2.1 MB' },
  { method: 'POST', target: '127.0.0.1:11434/api/chat', meta: 'llama3.2 · 200' },
  { method: 'WRITE', target: '~/…/NoteStack/notestack.db', meta: 'transcript' },
  { method: 'POST', target: '127.0.0.1:11434/api/chat', meta: 'enhance · 200' },
  { method: 'WRITE', target: '~/…/NoteStack/notestack.db', meta: 'notes, tasks' },
]

const facts = [
  {
    title: 'Audio stays on disk',
    text: 'Recordings are written to your Mac and never streamed to us. Delete the audio and keep the text whenever you like.',
  },
  {
    title: 'Transcripts you own',
    text: (
      <>
        Everything lives in a SQLite file under <code>~/Library/Application Support/NoteStack</code>. Back it
        up, export it, or wipe it.
      </>
    ),
  },
  {
    title: 'AI on localhost',
    text: 'Transcription, summaries, and Ask run through Ollama on your hardware. No account, no API key, no vendor retention policy.',
  },
]

const features = [
  { title: 'Enhance notes', text: 'Your rough bullets plus the transcript, merged into clean notes.' },
  { title: 'Ask across meetings', text: 'Chat with your whole meeting history, answered from local notes.' },
  { title: 'Meeting briefs', text: 'Context from past conversations with the same people, before you join.' },
  { title: 'Templates', text: '1:1s, sales calls, standups. Notes come out in the shape you need.' },
  { title: 'Tasks & daily digest', text: 'Action items pulled out automatically, rolled up into one daily view.' },
  { title: 'Live Assist', text: 'A floating pane with transcript, notes, and quick AI prompts mid-call.' },
  { title: 'Dictation', text: 'Hold a key, talk, and the text lands on your clipboard.' },
  { title: 'Search & restore', text: 'Full-text search over every transcript. Deleted meetings go to Trash first.' },
  { title: 'Pick your model', text: 'Start light on an 8 GB Mac, step up to Mistral 7B when you have the RAM.' },
]

const connectors = [
  { name: 'Google Calendar', mode: 'Read', text: 'Upcoming meetings, start prompts, and briefs.' },
  { name: 'Slack', mode: 'Post', text: 'Send a summary to a channel when you choose, or after every enhance.' },
  { name: 'Notion', mode: 'Export', text: 'Push enhanced notes into a database.' },
  { name: 'Zapier', mode: 'Webhook', text: 'HubSpot, Attio, Salesforce, Linear, and the rest.' },
]

const comparison = [
  { row: 'Where audio is processed', us: 'On your Mac', them: 'Vendor servers' },
  { row: 'Who runs the AI', us: 'Ollama, on your hardware', them: 'A third-party LLM API' },
  { row: 'Account required', us: 'No', them: 'Yes' },
  { row: 'Bot joins your call', us: 'Never', them: 'Often' },
  { row: 'Data retention', us: 'Whatever you decide', them: 'Vendor policy' },
  { row: 'Price', us: 'Free during beta', them: 'Monthly per seat' },
]

const faqs = [
  {
    q: 'Do I need to install Ollama?',
    a: (
      <>
        Yes. NoteStack talks to Ollama on <code>localhost:11434</code> for transcription and notes. The first-run
        setup checks for it, links you to the installer, and pulls a model sized for your Mac.
      </>
    ),
  },
  {
    q: 'Which models does it use?',
    a: (
      <>
        Speech runs on <code>gemma4:e4b</code>. For notes, Llama 3.2 is a good default on 8 GB Macs; Mistral 7B
        gives richer notes if you have 16 GB. You can switch any time in Settings.
      </>
    ),
  },
  {
    q: 'Does a bot join my Zoom, Meet, or Teams call?',
    a: 'No. NoteStack listens on your Mac, so there is nothing to invite and nothing for other attendees to see. It works the same for in-person meetings.',
  },
  {
    q: 'Does anything ever leave my Mac?',
    a: 'Only what you send. Connectors like Slack, Notion, and Zapier are off until you set them up, and they share the notes you choose, never raw audio.',
  },
  {
    q: 'What does it cost?',
    a: 'NoteStack is free while it’s in beta. There’s no account to create.',
  },
  {
    q: 'What do I need to run it?',
    a: 'macOS 13 or later. The build is universal, so it runs on both Apple Silicon and Intel Macs.',
  },
]

export function HomePage() {
  return (
    <>
      <HeroSection />
      <PrivacySection />
      <WorkflowSection />
      <FeaturesSection />
      <ConnectorsSection />
      <CompareSection />
      <FaqSection />
      <DownloadSection />
    </>
  )
}

function SectionKicker({ num, children }: { num: string; children: string }) {
  return (
    <p className="ns-kicker">
      <span className="ns-kicker-num">{num}</span>
      <span aria-hidden>—</span>
      {children}
    </p>
  )
}

function HeroSection() {
  return (
    <section className="ns-hero">
      <div className="ns-container">
        <p className="ns-kicker">AI meeting notes for Mac</p>
        <h1 className="ns-display ns-hero-title mt-6">
          Meeting notes that <em>never</em> leave your Mac.
        </h1>

        <div className="mt-10 grid gap-8 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-16">
          <div>
            <p className="ns-section-lead mt-0">
              NoteStack records, transcribes, and summarizes your meetings with Ollama running on your own
              machine. No bot in the call. No audio in someone else’s cloud.
            </p>
            <ul className="ns-hero-meta" aria-label="Highlights">
              <li>No account</li>
              <li>No meeting bot</li>
              <li>Runs on Ollama</li>
              <li>Free during beta</li>
            </ul>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row lg:pb-1">
            <DownloadButton size="large" />
            <a href="#how-it-works" className="ns-btn-secondary">
              See how it works
              <span className="ns-arrow" aria-hidden>
                ↓
              </span>
            </a>
          </div>
        </div>

        <div className="ns-hero-stage">
          <HeroDemo />
        </div>
      </div>
    </section>
  )
}

function PrivacySection() {
  return (
    <section id="privacy" className="ns-section ns-dark">
      <div className="ns-container">
        <div className="ns-privacy-grid">
          <Reveal>
            <SectionKicker num="01">Privacy</SectionKicker>
            <h2 className="ns-section-heading mt-5">
              Open the network tab. <em>It’s quiet.</em>
            </h2>
            <p className="ns-section-lead">
              Cloud notepads are convenient right up until someone asks where the recording went. With NoteStack
              the answer is short: it’s on your laptop. Every model call goes to localhost.
            </p>
          </Reveal>

          <Reveal className="ns-log" delay={120}>
            <div className="ns-log-head">
              <span>Activity · last meeting</span>
              <span>all local</span>
            </div>
            <ul className="ns-log-rows" aria-label="Example of NoteStack activity during a meeting">
              {networkLog.map((row, i) => (
                <li key={i} className="ns-log-row" style={{ transitionDelay: `${250 + i * 140}ms` }}>
                  <span className="ns-log-method">{row.method}</span>
                  <span>{row.target}</span>
                  <span className="ns-log-dim">{row.meta}</span>
                </li>
              ))}
            </ul>
            <div className="ns-log-foot">
              <span>Meeting data sent to NoteStack servers</span>
              <strong>0 B</strong>
            </div>
          </Reveal>
        </div>

        <div className="ns-facts">
          {facts.map((fact, i) => (
            <Reveal key={fact.title} className="ns-fact" delay={i * 100}>
              <h3>{fact.title}</h3>
              <p>{fact.text}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function WorkflowSection() {
  return (
    <section id="how-it-works" className="ns-section">
      <div className="ns-container">
        <Reveal className="ns-section-head">
          <div>
            <SectionKicker num="02">How it works</SectionKicker>
            <h2 className="ns-section-heading mt-5">
              Before, during, <em>and after</em> every call.
            </h2>
          </div>
          <p className="ns-section-lead">
            NoteStack handles the busywork around a meeting so you can pay attention to the people in it.
          </p>
        </Reveal>
        <WorkflowTabs />
      </div>
    </section>
  )
}

function FeaturesSection() {
  return (
    <section id="features" className="ns-section ns-rule-top">
      <div className="ns-container">
        <Reveal className="ns-section-head">
          <div>
            <SectionKicker num="03">Features</SectionKicker>
            <h2 className="ns-section-heading mt-5">Everything else in the box.</h2>
          </div>
          <p className="ns-section-lead">
            The tools you’d expect from a modern AI notepad, built so none of them need the internet.
          </p>
        </Reveal>
        <Reveal as="ul" className="ns-index">
          {features.map((f, i) => (
            <li key={f.title} className="ns-index-item">
              <span>{String(i + 1).padStart(2, '0')}</span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  )
}

function ConnectorsSection() {
  return (
    <section id="integrations" className="ns-section ns-rule-top">
      <div className="ns-container">
        <Reveal className="ns-section-head">
          <div>
            <SectionKicker num="04">Connectors</SectionKicker>
            <h2 className="ns-section-heading mt-5">
              Share when you choose, <em>not by default.</em>
            </h2>
          </div>
          <p className="ns-section-lead">
            Capture and AI always happen on your Mac. Notes only go out through connectors you switch on.
          </p>
        </Reveal>

        <Reveal className="ns-flow">
          <div className="ns-flow-box ns-flow-local">
            <div className="ns-flow-label">
              <span>Your Mac</span>
              <span>Always local</span>
            </div>
            <div className="ns-flow-steps">
              <div className="ns-flow-step">
                <span>01</span>
                <strong>Record</strong>
                <em>microphone → disk</em>
              </div>
              <div className="ns-flow-step">
                <span>02</span>
                <strong>Transcribe</strong>
                <em>gemma4 via Ollama</em>
              </div>
              <div className="ns-flow-step">
                <span>03</span>
                <strong>Summarize & enhance</strong>
                <em>your model choice</em>
              </div>
              <div className="ns-flow-step">
                <span>04</span>
                <strong>Store</strong>
                <em>SQLite on device</em>
              </div>
            </div>
            <p className="ns-flow-note">
              <strong>Works with Wi-Fi off.</strong> Nothing here needs the internet.
            </p>
          </div>

          <div className="ns-flow-arrow" aria-hidden>
            <svg viewBox="0 0 72 12" fill="none">
              <path d="M0 6h68" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 4" />
              <path d="M64 1l6 5-6 5" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>

          <div className="ns-flow-box ns-flow-optional">
            <div className="ns-flow-label">
              <span>Only if you connect</span>
              <span>Off by default</span>
            </div>
            <div className="ns-connectors">
              {connectors.map((c) => (
                <div key={c.name} className="ns-connector">
                  <strong>{c.name}</strong>
                  <span>{c.mode}</span>
                  <p>{c.text}</p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

function CompareSection() {
  return (
    <section className="ns-section ns-rule-top">
      <div className="ns-container">
        <Reveal className="ns-section-head">
          <div>
            <SectionKicker num="05">Compare</SectionKicker>
            <h2 className="ns-section-heading mt-5">Same convenience. Different address.</h2>
          </div>
          <p className="ns-section-lead">
            How NoteStack stacks up against the typical cloud AI notepad.
          </p>
        </Reveal>
        <Reveal className="ns-compare">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Question</span>
                </th>
                <th scope="col" className="ns-compare-us">
                  NoteStack
                </th>
                <th scope="col">Typical cloud notepad</th>
              </tr>
            </thead>
            <tbody>
              {comparison.map((r) => (
                <tr key={r.row}>
                  <th scope="row">{r.row}</th>
                  <td className="ns-compare-us">{r.us}</td>
                  <td>{r.them}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
      </div>
    </section>
  )
}

function FaqSection() {
  return (
    <section id="faq" className="ns-section ns-rule-top">
      <div className="ns-container ns-faq-grid">
        <Reveal>
          <SectionKicker num="06">FAQ</SectionKicker>
          <h2 className="ns-section-heading mt-5">Questions, answered.</h2>
          <p className="ns-section-lead">
            Anything else? Our{' '}
            <a href="/privacy" className="ns-text-link">
              privacy policy
            </a>{' '}
            spells out exactly what the app and this site do with data.
          </p>
        </Reveal>
        <Reveal className="ns-faq" delay={100}>
          {faqs.map((f, i) => (
            <details key={f.q} open={i === 0}>
              <summary>
                {f.q}
                <span className="ns-faq-icon" aria-hidden />
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </Reveal>
      </div>
    </section>
  )
}

function DownloadSection() {
  return (
    <section id="download" className="pb-16 sm:pb-24">
      <div className="ns-container">
        <Reveal className="ns-cta">
          <img
            src="/brand/notestack-logo-stacked-dark.png"
            alt=""
            aria-hidden
            className="ns-cta-mark"
            width={384}
            height={392}
            decoding="async"
          />
          <NoteStackLogo height={32} variant="dark" className="ns-cta-logo" />
          <p className="ns-kicker">Download</p>
          <h2 className="ns-section-heading mt-5">
            Your meetings are <em>nobody else’s</em> business.
          </h2>
          <p className="ns-section-lead">
            Install NoteStack, pull a model, and your next meeting writes its own notes, on your Mac.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <DownloadButton size="large" className="ns-btn-on-dark" />
          </div>
          <p className="ns-cta-foot">macOS 13+ · Apple Silicon & Intel · Free during beta</p>
        </Reveal>
      </div>
    </section>
  )
}