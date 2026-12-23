import { useMemo, useState } from "react";
import { updateTranscript } from "../api";
import type { MeetingTask, Transcript } from "../types";

interface Props {
  transcripts: Transcript[];
  onUpdated: (t: Transcript) => void;
  onOpenTranscript: (id: string) => void;
}

function parseTasks(json: string): MeetingTask[] {
  try {
    const raw = JSON.parse(json) as MeetingTask[];
    if (!Array.isArray(raw)) return [];
    return raw.filter((t) => t && typeof t.title === "string");
  } catch {
    return [];
  }
}

export function TasksPanel({ transcripts, onUpdated, onOpenTranscript }: Props) {
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");

  const rows = useMemo(() => {
    const out: {
      task: MeetingTask;
      taskIndex: number;
      transcript: Transcript;
    }[] = [];
    for (const t of transcripts) {
      const list = parseTasks(t.tasks_json);
      list.forEach((task, idx) => {
        out.push({ task, taskIndex: idx, transcript: t });
      });
    }
    return out;
  }, [transcripts]);

  const filtered = useMemo(() => {
    if (filter === "open") return rows.filter((r) => !r.task.done);
    if (filter === "done") return rows.filter((r) => r.task.done);
    return rows;
  }, [rows, filter]);

  const toggle = async (transcript: Transcript, taskIndex: number) => {
    const list = parseTasks(transcript.tasks_json);
    const next = list.map((item, i) =>
      i === taskIndex ? { ...item, done: !item.done } : item,
    );
    const updated = await updateTranscript({
      id: transcript.id,
      tasks_json: JSON.stringify(next),
    });
    onUpdated(updated);
  };

  const openCount = rows.filter((r) => !r.task.done).length;
  const doneCount = rows.filter((r) => r.task.done).length;

  return (
    <div className="panel">
      <div className="row between" style={{ alignItems: "flex-end", marginBottom: "1rem" }}>
        <div>
          <p className="ns-kicker">
            <span className="ns-kicker-num">Tasks</span>
            <span>—</span>
            <span>Extracted locally</span>
          </p>
          <h2>Action items</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Pulled automatically when you enhance notes. Check them off here or inside any meeting.
          </p>
        </div>
        <div className="segmented" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={filter === "open"}
            className={filter === "open" ? "active" : ""}
            onClick={() => setFilter("open")}
          >
            Open ({openCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "done"}
            className={filter === "done" ? "active" : ""}
            onClick={() => setFilter("done")}
          >
            Done ({doneCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            className={filter === "all" ? "active" : ""}
            onClick={() => setFilter("all")}
          >
            All ({rows.length})
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="sidebar-empty" style={{ padding: "2rem 1.25rem" }}>
          <p className="empty-title">
            {filter === "done" ? "No completed items yet" : "All caught up"}
          </p>
          <p className="muted small" style={{ margin: 0 }}>
            Run <strong>Enhance notes</strong> on a meeting to pull out owners and action items.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
          {filtered.map((row) => (
            <div
              key={`${row.transcript.id}-${row.taskIndex}`}
              className={`task-row${row.task.done ? " done" : ""}`}
              style={{ justifyContent: "space-between", alignItems: "center" }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "0.6rem",
                  flex: 1,
                  cursor: "pointer",
                  margin: 0,
                }}
              >
                <input
                  type="checkbox"
                  checked={row.task.done}
                  onChange={() => void toggle(row.transcript, row.taskIndex)}
                />
                <span>
                  <span className="task-title">{row.task.title}</span>
                  {row.task.assignee && (
                    <span className="task-assignee">{row.task.assignee}</span>
                  )}
                </span>
              </label>
              <button
                type="button"
                className="ghost sm"
                onClick={() => onOpenTranscript(row.transcript.id)}
              >
                {row.transcript.title} →
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
