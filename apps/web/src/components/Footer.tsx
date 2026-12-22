import { Link } from 'react-router-dom'
import { NoteStackLogo } from './NoteStackLogo'

type FooterLink = { label: string; href: string } | { label: string; to: string }

const columns: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'How it works', href: '/#how-it-works' },
      { label: 'Features', href: '/#features' },
      { label: 'Connectors', href: '/#integrations' },
      { label: 'Download', href: '/#download' },
    ],
  },
  {
    title: 'Trust',
    links: [
      { label: 'Privacy', href: '/#privacy' },
      { label: 'FAQ', href: '/#faq' },
      { label: 'Privacy Policy', to: '/privacy' },
    ],
  },
]

const YEAR = new Date().getFullYear()

export function Footer() {
  return (
    <footer className="ns-footer">
      <div className="ns-container py-14">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div className="max-w-sm">
            <NoteStackLogo height={26} />
            <p className="mt-4 text-sm leading-relaxed text-[var(--color-ns-text-secondary)]">
              The AI meeting notepad that keeps every recording, transcript, and summary on your Mac.
            </p>
          </div>
          {columns.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <p className="ns-kicker">{col.title}</p>
              <ul className="mt-4 flex flex-col gap-2.5 text-sm">
                {col.links.map((item) => (
                  <li key={item.label}>
                    {'to' in item ? <Link to={item.to}>{item.label}</Link> : <a href={item.href}>{item.label}</a>}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-2 border-t border-[var(--color-ns-border)] pt-6 font-mono text-xs text-[var(--color-ns-text-muted)] sm:flex-row sm:justify-between">
          <p>© {YEAR} NoteStack</p>
          <p>Made for people who’d rather not upload their meetings.</p>
        </div>
      </div>
    </footer>
  )
}
