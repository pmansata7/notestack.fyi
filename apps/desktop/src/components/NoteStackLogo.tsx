type NoteStackLogoProps = {
  className?: string;
  height?: number;
  variant?: "light" | "dark";
};

const logoSrc = {
  light: "/brand/notestack-logo-horizontal.png",
  dark: "/brand/notestack-logo-horizontal-dark.png",
} as const;

export function NoteStackLogo({
  className = "",
  height = 28,
  variant = "light",
}: NoteStackLogoProps) {
  const aspect = variant === "dark" ? 1428 / 370 : 1444 / 386;

  return (
    <img
      src={logoSrc[variant]}
      alt="NoteStack"
      className={className}
      height={height}
      width={Math.round(height * aspect)}
      decoding="async"
      style={{
        display: "block",
        height,
        width: "auto",
        maxWidth: "100%",
        userSelect: "none",
      }}
    />
  );
}