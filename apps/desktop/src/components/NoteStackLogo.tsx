import { NoteStackMark } from "./NoteStackMark";

type NoteStackLogoProps = {
  className?: string;
  height?: number;
  variant?: "light" | "dark";
};

export function NoteStackLogo({
  className = "",
  height = 28,
  variant = "light",
}: NoteStackLogoProps) {
  const wordmarkColor = variant === "dark" ? "#f4f1ea" : "#171614";
  const wordmarkSize = Math.round(height * 0.62);

  return (
    <span
      className={`ns-logo ${className}`.trim()}
      role="img"
      aria-label="NoteStack"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: Math.max(8, Math.round(height * 0.3)),
        maxWidth: "100%",
        userSelect: "none",
      }}
    >
      <NoteStackMark size={height} variant={variant} />
      <span
        style={{
          fontSize: wordmarkSize,
          lineHeight: 1,
          fontWeight: 700,
          letterSpacing: "-0.035em",
          color: wordmarkColor,
          fontFamily: "var(--font-sans, 'Geist', ui-sans-serif, system-ui, sans-serif)",
          whiteSpace: "nowrap",
        }}
      >
        NoteStack
      </span>
    </span>
  );
}