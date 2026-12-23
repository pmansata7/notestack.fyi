import { useEffect, useMemo, useRef, useState } from "react";
import type { Folder, Transcript } from "../types";

export interface PaletteAction {
  id: string;
  label: string;
  hint?: string;
  group: "Actions" | "Meetings" | "Folders" | "Navigate";
  run: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  transcripts: Transcript[];
  folders: Folder[];
  recording: boolean;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onNewBlankNote: () => void;
  onSelectTranscript: (id: string) => void;
  onSelectFolder: (folderId: string | null) => void;
  onNavigate: (view: string) => void;
}

export function CommandPalette({
  open,
  onClose,
  transcripts,
  folders,
  recording,
  onStartRecording,
  onStopRecording,
  onNewBlankNote,
  onSelectTranscript,
  onSelectFolder,
  onNavigate,
}: Props) {
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setCursor(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo<PaletteAction[]>(() => {
    const base: PaletteAction[] = [
      recording
        ? {
            id: "act-stop",
            label: "End current recording",
            hint: "⌘⇧R",
            group: "Actions",
            run: onStopRecording,
          }
        : {
            id: "act-rec",
            label: "Start recording new meeting",
            hint: "⌘⇧R",
            group: "Actions",
            run: onStartRecording,
          },
      {
        id: "act-blank",
        label: "Create blank meeting note",
        hint: "⌘N",
        group: "Actions",
        run: onNewBlankNote,
      },
      {
        id: "nav-ask",
        label: "Ask across all meetings",
        hint: "AI chat",
        group: "Navigate",
        run: () => onNavigate("ask"),
      },
      {
        id: "nav-library",
        label: "Templates & Recipes",
        hint: "Customize AI",
        group: "Navigate",
        run: () => onNavigate("library"),
      },
      {
        id: "nav-tasks",
        label: "Action items & tasks",
        group: "Navigate",
        run: () => onNavigate("tasks"),
      },
      {
        id: "nav-calendar",
        label: "Calendar, briefs & daily digest",
        group: "Navigate",
        run: () => onNavigate("assistant"),
      },
      {
        id: "nav-connectors",
        label: "Connectors (Slack, Notion, Zapier)",
        group: "Navigate",
        run: () => onNavigate("connectors"),
      },
      {
        id: "nav-settings",
        label: "Settings & Ollama models",
        group: "Navigate",
        run: () => onNavigate("settings"),
      },
    ];

    for (const f of folders) {
      base.push({
        id: `folder-${f.id}`,
        label: `Folder: ${f.name}`,
        hint: "Filter",
        group: "Folders",
        run: () => {
          onNavigate("main");
          onSelectFolder(f.id);
        },
      });
    }

    for (const t of transcripts.slice(0, 20)) {
      base.push({
        id: `note-${t.id}`,
        label: t.title,
        hint: t.attendees ? t.attendees.split(",")[0]?.trim() : new Date(t.created_at).toLocaleDateString(),
        group: "Meetings",
        run: () => {
          onNavigate("main");
          onSelectTranscript(t.id);
        },
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 14);
    return base.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        (i.hint && i.hint.toLowerCase().includes(q)) ||
        i.group.toLowerCase().includes(q),
    );
  }, [
    query,
    recording,
    folders,
    transcripts,
    onStartRecording,
    onStopRecording,
    onNewBlankNote,
    onNavigate,
    onSelectFolder,
    onSelectTranscript,
  ]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  if (!open) return null;

  const runSelected = (item?: PaletteAction) => {
    if (!item) return;
    onClose();
    item.run();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmdk-dialog">
        <div className="cmdk-input-wrap">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a meeting, folder, or action…"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setCursor((c) => Math.min(items.length - 1, c + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setCursor((c) => Math.max(0, c - 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                runSelected(items[cursor]);
              }
            }}
          />
        </div>
        <div className="cmdk-list">
          {items.length === 0 ? (
            <p className="muted small" style={{ padding: "0.75rem 0.9rem", margin: 0 }}>
              No matching meetings or commands.
            </p>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`cmdk-item${idx === cursor ? " active" : ""}`}
                onMouseEnter={() => setCursor(idx)}
                onClick={() => runSelected(item)}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.55rem", minWidth: 0 }}>
                  <span className="mini-tag">{item.group}</span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.label}</span>
                </span>
                {item.hint && <span className="kbd">{item.hint}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
