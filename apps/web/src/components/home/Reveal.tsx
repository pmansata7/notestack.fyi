import { useEffect, useRef, type ElementType, type ReactNode, type CSSProperties } from 'react'

type RevealProps = {
  as?: ElementType
  className?: string
  children: ReactNode
  /** Delay in ms before the element animates in. */
  delay?: number
  id?: string
}

/** Fades/slides children in the first time they scroll into view. */
export function Reveal({ as: Tag = 'div', className = '', children, delay = 0, id }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) {
      return
    }
    if (!('IntersectionObserver' in window)) {
      el.classList.add('is-visible')
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            io.unobserve(entry.target)
          }
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.1 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const style: CSSProperties | undefined = delay ? { transitionDelay: `${delay}ms` } : undefined

  return (
    <Tag ref={ref} id={id} className={className} data-reveal="" style={style}>
      {children}
    </Tag>
  )
}
