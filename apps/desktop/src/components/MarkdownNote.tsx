import type { ReactNode } from "react";

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={key++} className="mono">
          {token.slice(1, -1)}
        </code>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

interface Props {
  content: string;
  className?: string;
}

export function MarkdownNote({ content, className = "" }: Props) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  let key = 0;

  const flushBullets = () => {
    if (bullets.length === 0) return;
    const list = bullets;
    bullets = [];
    blocks.push(
      <ul key={key++}>
        {list.map((item, idx) => (
          <li key={idx}>
            <span className="ns-bullet-dot" aria-hidden />
            <span>{renderInline(item)}</span>
          </li>
        ))}
      </ul>,
    );
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === "---") {
      flushBullets();
      continue;
    }

    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushBullets();
      blocks.push(<h4 key={key++}>{headingMatch[2].replace(/\*\*/g, "")}</h4>);
      continue;
    }

    const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(?:\[[ xX]\]\s*)?(.+)$/);
    if (bulletMatch) {
      bullets.push(bulletMatch[1]);
      continue;
    }

    flushBullets();
    blocks.push(<p key={key++}>{renderInline(line)}</p>);
  }
  flushBullets();

  return <div className={`enhanced-doc ${className}`.trim()}>{blocks}</div>;
}
