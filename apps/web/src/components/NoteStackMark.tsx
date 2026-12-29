type NoteStackMarkProps = {
  className?: string
  size?: number
  /** Kept for API compatibility; finals use the full-color mark asset. */
  variant?: 'light' | 'dark'
}

export function NoteStackMark({
  className = '',
  size = 28,
}: NoteStackMarkProps) {
  return (
    <img
      src="/brand/notestack-mark-color.png"
      alt=""
      aria-hidden
      className={className}
      width={size}
      height={size}
      decoding="async"
      style={{ width: size, height: size }}
    />
  )
}