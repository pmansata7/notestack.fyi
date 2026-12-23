import { useState } from "react";
import { runLiveSkill } from "../api";
import { formatInvokeError } from "../lib/errors";
import { LIVE_SKILLS, type AppSettings } from "../types";
import { MarkdownNote } from "./MarkdownNote";

interface Props {
  visible: boolean;
  elapsedMs: number;
  liveTranscript: string;
  manualNotes: string;
  onManualNotesChange: (v: string) => void;
  onLiveTranscriptChange: (v: string) => void;
  settings: AppSettings;
  onClose: () => void;
}

function formatElapsed(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export function FloatingPane({
  visible,
  elapsedMs,
  liveTranscript,
  manualNotes,
  onManualNotesChange,
  onLiveTranscriptChange,
  settings,
  onClose,
}: Props) {
  const [ask, setAsk] = useState("");
  const [askReply, setAskReply] = useState<string | null>(null);
  const [skillBusy, setSkillBusy] = useState(false);
  const [tab, setTab] = useState<"live" | "notes" | "ask">("ask");

  if (!visible) return null;

  const runSkill = async (skill: string) => {
    setSkillBusy(true);
    setAskReply(null);
    try {
      const text = await runLiveSkill(
        skill,
        liveTranscript,
        settings.default_model,
      );
      setAskReply(text);
      setTab("ask");
    } catch (e) {
      setAskReply(formatInvokeError(e));
    } finally {
      setSkillBusy(false);
    }
  };

  const submitAsk = async () => {
    if (!ask.trim()) return;
    setSkillBusy(true);
    try {
      const text = await runLiveSkill(
        ask.trim(),
        liveTranscript,
        settings.default_model,
      );
      setAskReply(text);
    } catch (e) {
      setAskReply(formatInvokeError(e));
    } finally {
      setSkillBusy(false);
    }
  };

  return (
    <div className="floating-pane" role="dialog" aria-label="Live assist">
      <header className="floating-header">
        <div className="row tight">
          <span className="rec-dot" aria-hidden />
          <strong style={{ fontSize: "0.84rem" }}>Live Assist</strong>
          <span className="mono" style={{ color: "var(--ns-on-dark-muted)" }}>
            {formatElapsed(elapsedMs)}
          </span>
        </div>
        <button
          type="button"
          className="ghost sm"
          style={{ color: "var(--ns-on-dark)" }}
          onClick={onClose}
        >
          Hide
        </button>
      </header>

      <div className="floating-body">
        <div className="segmented" style={{ alignSelf: "stretch" }}>
          {(
            [
              ["ask", "Ask & Skills"],
              ["notes", "Notes"],
              ["live", "Transcript"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              style={{ flex: 1 }}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "live" && (
          <textarea
            rows={7}
            style={{ marginTop: 0 }}
            value={liveTranscript}
            onChange={(e) => onLiveTranscriptChange(e.target.value)}
            placeholder="Live on-device transcript…"
          />
        )}

        {tab === "notes" && (
          <textarea
            rows={7}
            style={{ marginTop: 0 }}
            value={manualNotes}
            onChange={(e) => onManualNotesChange(e.target.value)}
            placeholder="Jot bullets while you listen…"
          />
        )}

        {tab === "ask" && (
          <>
            <div className="recipe-chips">
              {LIVE_SKILLS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="recipe-chip"
                  disabled={skillBusy}
                  onClick={() => void runSkill(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="ask-input-bar">
              <input
                value={ask}
                onChange={(e) => setAsk(e.target.value)}
                placeholder="Ask about this live call…"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void submitAsk();
                }}
              />
              <button
                type="button"
                className="sm"
                disabled={skillBusy || !ask.trim()}
                onClick={() => void submitAsk()}
              >
                {skillBusy ? "…" : "↵"}
              </button>
            </div>
            {askReply && (
              <div
                style={{
                  maxHeight: "11rem",
                  overflowY: "auto",
                  padding: "0.6rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--ns-bg-elevated)",
                  border: "1px solid var(--ns-border)",
                }}
              >
                <MarkdownNote content={askReply} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
