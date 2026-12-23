import { useState } from "react";
import { askMeetingsChat } from "../api";
import { formatInvokeError } from "../lib/errors";
import type { AppSettings, ChatMessage, Folder } from "../types";
import { MarkdownNote } from "./MarkdownNote";

interface Props {
  settings: AppSettings;
  folders: Folder[];
}

const STARTER_PROMPTS = [
  "What decisions did we make in recent meetings?",
  "List all open action items assigned to me.",
  "What customer concerns or feedback came up lately?",
  "Summarize my week in 5 bullet points.",
];

export function AskMeetingsPanel({ settings, folders }: Props) {
  const [folderId, setFolderId] = useState<string>("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);

  const send = async (promptText?: string) => {
    const q = (promptText ?? question).trim();
    if (!q || busy) return;
    setQuestion("");
    setBusy(true);
    const historySnapshot = [...messages];
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    try {
      const answer = await askMeetingsChat(q, {
        folderId: folderId || null,
        history: historySnapshot,
        model: settings.default_model,
      });
      setMessages((prev) => [...prev, { role: "assistant", content: answer }]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${formatInvokeError(e)}` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ask-shell">
      <header className="ask-shell-head">
        <div>
          <p className="ns-kicker">
            <span className="ns-kicker-num">Ask</span>
            <span>—</span>
            <span>Local archive chat</span>
          </p>
          <h2 className="ns-serif" style={{ margin: "0.2rem 0 0", fontSize: "1.75rem" }}>
            Ask across your meetings
          </h2>
        </div>

        <div className="row tight">
          <select
            className="note-meta-select"
            aria-label="Scope to folder"
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
          >
            <option value="">Scope: All meetings</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                Folder: {f.name}
              </option>
            ))}
          </select>
          {messages.length > 0 && (
            <button
              type="button"
              className="ghost sm"
              onClick={() => setMessages([])}
            >
              Clear
            </button>
          )}
        </div>
      </header>

      <div className="ask-shell-messages">
        {messages.length === 0 ? (
          <div style={{ margin: "auto 0", textAlign: "center", padding: "1.5rem 1rem" }}>
            <p className="muted" style={{ margin: "0 0 1rem", fontSize: "0.92rem" }}>
              Answers are generated locally with <strong>{settings.default_model}</strong> over your SQLite meeting history.
            </p>
            <div className="recipe-chips" style={{ justifyContent: "center" }}>
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="recipe-chip"
                  disabled={busy}
                  onClick={() => void send(p)}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div key={idx} className={`chat-bubble ${m.role}`}>
              {m.role === "assistant" ? (
                <MarkdownNote content={m.content} />
              ) : (
                m.content
              )}
            </div>
          ))
        )}
        {busy && (
          <span className="mono small ns-shimmer">
            Searching local notes with {settings.default_model}…
          </span>
        )}
      </div>

      <footer className="ask-shell-foot">
        <div className="ask-input-bar">
          <input
            value={question}
            disabled={busy}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="What did we decide about pricing last week?"
            onKeyDown={(e) => {
              if (e.key === "Enter") void send();
            }}
          />
          <button
            type="button"
            className="sm"
            disabled={busy || !question.trim()}
            onClick={() => void send()}
          >
            {busy ? "…" : "Ask ↵"}
          </button>
        </div>
      </footer>
    </div>
  );
}
