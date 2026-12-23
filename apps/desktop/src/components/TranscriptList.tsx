import type { Folder, Transcript } from "../types";

interface Props {
  items: Transcript[];
  folders: Folder[];
  selectedId: string | null;
  recordingId: string | null;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

function formatWhen(iso: string) {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

function formatDuration(ms: number | null) {
  if (!ms) return "";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function TranscriptList({
  items,
  folders,
  selectedId,
  recordingId,
  onSelect,
  onDelete,
}: Props) {
  const folderById = new Map(folders.map((f) => [f.id, f]));

  if (items.length === 0) {
    return (
      <div className="sidebar-empty">
        <p className="empty-title">No notes here yet</p>
        <p className="muted small" style={{ margin: 0 }}>
          Start recording or create a blank note above.
        </p>
      </div>
    );
  }

  return (
    <ul className="transcript-list">
      {items.map((t) => {
        const folder = t.folder_id ? folderById.get(t.folder_id) : null;
        const isRec = t.id === recordingId;
        const isEnhanced = t.ai_additions.trim().length > 0;
        return (
          <li key={t.id} className={t.id === selectedId ? "selected" : ""}>
            <button
              type="button"
              className="list-item"
              onClick={() => onSelect(t.id)}
            >
              <span className="title">
                {isRec ? "● " : ""}
                {t.title}
              </span>
              <span className="meta">
                <span>{formatWhen(t.created_at)}</span>
                {t.duration_ms ? <span>· {formatDuration(t.duration_ms)}</span> : null}
              </span>
              {(isEnhanced || folder) && (
                <span className="list-item-badges">
                  {isEnhanced && <span className="mini-tag enhanced">Enhanced</span>}
                  {folder && (
                    <span className="mini-tag">
                      <span
                        className="folder-dot"
                        style={{ background: folder.color, width: "0.38rem", height: "0.38rem" }}
                      />
                      {folder.name}
                    </span>
                  )}
                </span>
              )}
            </button>
            <button
              type="button"
              className="icon danger"
              title="Move to trash"
              aria-label={`Move ${t.title} to trash`}
              onClick={() => onDelete(t.id)}
            >
              ×
            </button>
          </li>
        );
      })}
    </ul>
  );
}
