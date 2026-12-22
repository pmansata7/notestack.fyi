import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { NoteStackLogo } from './NoteStackLogo'

const sectionLinks = [
  { label: 'How it works', href: '/#how-it-works' },
  { label: 'Privacy', href: '/#privacy' },
  { label: 'Features', href: '/#features' },
  { label: 'FAQ', href: '/#faq' },
]

export function Header() {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header className="ns-header" data-scrolled={scrolled}>
      <div className="ns-container flex items-center justify-between gap-4 py-3">
        <Link
          to="/"
          aria-label="NoteStack home"
          className="flex min-w-0 items-center rounded-lg outline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--color-ns-accent)]"
        >
          <NoteStackLogo height={26} className="max-w-[min(100%,12rem)]" />
        </Link>
        <nav aria-label="Primary" className="flex shrink-0 items-center gap-0.5">
          {sectionLinks.map((link) => (
            <a key={link.href} href={link.href} className="ns-nav-link hidden md:inline-flex">
              {link.label}
            </a>
          ))}
          <NavLink to="/privacy" className="ns-nav-link hidden lg:inline-flex">
            Policy
          </NavLink>
          <a href="/#download" className="ns-btn-primary ml-2 px-4 py-2 text-sm">
            Download
          </a>
        </nav>
      </div>
    </header>
  )
}
