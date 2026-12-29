type NoteStackLogoProps = {
  className?: string
  /** Rendered height in pixels. */
  height?: number
  variant?: 'light' | 'dark'
}

const logoSrc = {
  light: '/brand/notestack-logo-horizontal.png',
  dark: '/brand/notestack-logo-horizontal-dark.png',
} as const

export function NoteStackLogo({
  className = '',
  height = 32,
  variant = 'light',
}: NoteStackLogoProps) {
  return (
    <img
      src={logoSrc[variant]}
      alt="NoteStack"
      className={`block w-auto max-w-full ${className}`}
      height={height}
      width={Math.round(height * (variant === 'dark' ? 1428 / 370 : 1444 / 386))}
      decoding="async"
      style={{ height }}
    />
  )
}