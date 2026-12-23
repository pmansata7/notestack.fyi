import { useCallback, useEffect, useState } from "react";
import { listTranscripts, purgeTranscript, restoreTranscript } from "../api";
import type { Transcript } from "../types";

interface Props {
  onRestored: () => void;
}

export function TrashPanel({ onRestored }: Props) {
  const [items, setItems] = useState<Transcript[]>([]);

  const load = useCallback(async () => {
    const all = await listTranscripts(true);
    setItems(all.filter((t) => t.deleted_at));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="panel">
      <p className="ns-kicker">
        <span className="ns-kicker-num">Trash</span>
        <span>—</span>
        <span>Local recovery</span>
      </p>
      <h2>Recently deleted</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Restore notes back to your library or delete them permanently from disk.
      </p>
      {items.length === 0 ? (
        <div className="sidebar-empty" style={{ padding: "2rem 1.25rem", marginTop: "1rem" }}>
          <p className="empty-title">Trash is empty</p>
          <p className="muted small" style={{ margin: 0 }}>
            Deleted meetings land here first so nothing is lost by accident.
          </p>
        </div>
      ) : (
        <ul className="event-list">
          {items.map((t) => (
            <li key={t.id}>
              <div>
                <strong style={{ fontSize: "0.88rem", display: "block" }}>{t.title}</strong>
                <span className="mono muted">
                  Deleted{" "}
                  {t.deleted_at ? new Date(t.deleted_at).toLocaleString() : ""}
                </span>
              </div>
              <div className="row tight">
                <button
                  type="button"
                  className="secondary sm"
                  onClick={async () => {
                    await restoreTranscript(t.id);
                    await load();
                    onRestored();
                  }}
                >
                  Restore
                </button>
                <button
                  type="button"
                  className="ghost sm"
                  style={{ color: "var(--ns-rec)" }}
                  onClick={async () => {
                    await purgeTranscript(t.id);
                    await load();
                  }}
                >
                  Delete forever
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
