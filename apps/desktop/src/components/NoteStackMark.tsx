import type { CSSProperties } from "react";

type NoteStackMarkProps = {
  className?: string;
  size?: number;
  /** Light UI surfaces use editorial ink + deep teal; dark surfaces use warm paper + mint teal. */
  variant?: "light" | "dark";
};

export function NoteStackMark({
  className = "",
  size = 28,
  variant = "light",
}: NoteStackMarkProps) {
  const isDark = variant === "dark";

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      style={
        isDark
          ? ({
              "--notestack-bar": "#f4f1ea",
              "--notestack-accent": "#7fd8c3",
              display: "block",
              flexShrink: 0,
            } as CSSProperties)
          : ({
              "--notestack-bar": "#171614",
              "--notestack-accent": "#0f5c4e",
              display: "block",
              flexShrink: 0,
            } as CSSProperties)
      }
    >
      <path d="M7 9h31.2l3.8 7.2H10.8L7 9z" fill="var(--notestack-bar)" />
      <path d="M7 20h12.4l3.8 7.2H7V20z" fill="var(--notestack-accent)" />
      <path d="M19.4 20h19l3.6 7.2H23.2L19.4 20z" fill="var(--notestack-bar)" />
      <path d="M7 31h31.2l3.8 7.2H10.8L7 31z" fill="var(--notestack-bar)" />
    </svg>
  );
}
