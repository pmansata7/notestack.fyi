import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  askMeetingChat,
  enhanceNotes,
  generateInstantSummary,
  runMeetingRecipe,
  stripAudioAfterTranscribe,
  transcribeRecordingAudio,
  updateTranscript,
} from "../api";
import { formatInvokeError } from "../lib/errors";
import { allRecipes, allTemplates } from "../lib/settings";
import type {
  AppSettings,
  CalendarEvent,
  ChatMessage,
  Folder,
  MeetingRecipe,
  MeetingTask,
  Transcript,
} from "../types";
import { FormattedTranscript } from "./FormattedTranscript";
import { MarkdownNote } from "./MarkdownNote";
import { NoteStackMark } from "./NoteStackMark";
import { ShareMenu, runAutoShareIfConfigured } from "./ShareMenu";

export interface ActiveRecordingProps {
  liveText: string;
  manualNotes: string;
  elapsedMs: number;
  paused: boolean;
  audioLevel: number;
  onLiveTextChange: (v: string) => void;
  onManualNotesChange: (v: string) => void;
  onTogglePause: () => void;
  onStop: () => void;
}

interface Props {
  transcript: Transcript | null;
  settings: AppSettings;
  folders: Folder[];
  upcomingEvents: CalendarEvent[];
  onUpdated: (t: Transcript) => void;
  onStartRecording: (opts?: {
    title?: string;
    existingTranscript?: Transcript;
    attendees?: string;
  }) => void;
  onNewBlankNote: () => void;
  peekTranscriptId: string | null;
  onPeek: (id: string | null) => void;
  allTranscripts: Transcript[];
  activeRecording?: ActiveRecordingProps;
}

type NoteTab = "split" | "enhanced" | "notes" | "transcript";

function parseTasks(json: string): MeetingTask[] {
  try {
    const raw = JSON.parse(json) as MeetingTask[];
    return Array.isArray(raw)
      ? raw.filter((t) => t && typeof t.title === "string")
      : [];
  } catch {
    return [];
  }
}

function formatDuration(ms: number | null): string {
  if (!ms || ms <= 0) return "";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function attendeeInitials(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((entry) => {
      const cleaned = entry.replace(/<[^>]+>/g, "").split("@")[0].trim();
      const parts = cleaned.split(/[\s._-]+/).filter(Boolean);
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
      }
      return cleaned.slice(0, 2).toUpperCase() || "?";
    });
}

export function TranscriptDetail({
  transcript,
  settings,
  folders,
  upcomingEvents,
  onUpdated,
  onStartRecording,
  onNewBlankNote,
  peekTranscriptId,
  onPeek,
  allTranscripts,
  activeRecording,
}: Props) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [manual, setManual] = useState("");
  const [aiAdditions, setAiAdditions] = useState("");
  const [instant, setInstant] = useState("");
  const [templateId, setTemplateId] = useState("general");
  const [folderId, setFolderId] = useState<string>("");
  const [attendees, setAttendees] = useState("");
  const [tasks, setTasks] = useState<MeetingTask[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");

  const [tab, setTab] = useState<NoteTab>("split");
  const [editRawEnhanced, setEditRawEnhanced] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<"info" | "success" | "error">("info");

  // Inline Granola Ask + Recipes thread per meeting
  const [askInput, setAskInput] = useState("");
  const [chatThread, setChatThread] = useState<ChatMessage[]>([]);
  const [askBusy, setAskBusy] = useState(false);

  const hydratedIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const askInputRef = useRef<HTMLInputElement>(null);

  const templates = useMemo(() => allTemplates(settings), [settings]);
  const recipes = useMemo(() => allRecipes(settings), [settings]);

  const peek = useMemo(
    () => allTranscripts.find((t) => t.id === peekTranscriptId) ?? null,
    [allTranscripts, peekTranscriptId],
  );

  // Hydrate form state when switching transcripts
  useEffect(() => {
    if (!transcript) {
      hydratedIdRef.current = null;
      return;
    }
    const isNewNote = hydratedIdRef.current !== transcript.id;
    hydratedIdRef.current = transcript.id;

    if (activeRecording) {
      setText(activeRecording.liveText);
      setManual(activeRecording.manualNotes);
      if (isNewNote) {
        setTitle(transcript.title);
        setTemplateId(transcript.template_id || "general");
        setFolderId(transcript.folder_id || "");
        setAttendees(transcript.attendees || "");
        setTab("split");
        setChatThread([]);
      }
      return;
    }

    setTitle(transcript.title);
    setText(transcript.transcript_text);
    setManual(transcript.manual_notes);
    setAiAdditions(transcript.ai_additions);
    setInstant(transcript.instant_summary);
    setTemplateId(transcript.template_id || "general");
    setFolderId(transcript.folder_id || "");
    setAttendees(transcript.attendees || "");
    setTasks(parseTasks(transcript.tasks_json));
    if (isNewNote) {
      setMessage(null);
      setChatThread([]);
      setEditRawEnhanced(false);
      setSaveState("idle");
      setTab(transcript.ai_additions.trim() ? "split" : "split");
    }
  }, [transcript, activeRecording]);

  // Keep live recording streams synchronized
  useEffect(() => {
    if (!activeRecording) return;
    setText(activeRecording.liveText);
    setManual(activeRecording.manualNotes);
  }, [activeRecording]);

  // Keyboard shortcuts scoped to note workspace (⌘S save, ⌘E enhance, ⌘/ focus Ask)
  const persistNow = useCallback(
    async (overrides?: Partial<{
      title: string;
      text: string;
      manual: string;
      aiAdditions: string;
      instant: string;
      templateId: string;
      folderId: string;
      attendees: string;
      tasks: MeetingTask[];
    }>) => {
      if (!transcript || activeRecording) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      setSaveState("saving");
      try {
        const nextFolder = overrides?.folderId ?? folderId;
        const updated = await updateTranscript({
          id: transcript.id,
          title: overrides?.title ?? title,
          transcript_text: overrides?.text ?? text,
          manual_notes: overrides?.manual ?? manual,
          ai_additions: overrides?.aiAdditions ?? aiAdditions,
          instant_summary: overrides?.instant ?? instant,
          template_id: overrides?.templateId ?? templateId,
          folder_id: nextFolder || undefined,
          clear_folder: nextFolder === "",
          attendees: overrides?.attendees ?? attendees,
          tasks_json: JSON.stringify(overrides?.tasks ?? tasks),
        });
        onUpdated(updated);
        setSaveState("saved");
      } catch (e) {
        setMessageKind("error");
        setMessage(formatInvokeError(e));
        setSaveState("idle");
      }
    },
    [
      transcript,
      activeRecording,
      title,
      text,
      manual,
      aiAdditions,
      instant,
      templateId,
      folderId,
      attendees,
      tasks,
      onUpdated,
    ],
  );

  const scheduleAutoSave = useCallback(
    (overrides?: Parameters<typeof persistNow>[0]) => {
      if (!transcript || activeRecording) return;
      setSaveState("idle");
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void persistNow(overrides);
      }, 650);
    },
    [transcript, activeRecording, persistNow],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string | null, kind: "info" | "success" | "error" = "info") => {
    setMessage(msg);
    setMessageKind(kind);
  };

  const enhance = useCallback(
    async (overrideTemplateId?: string) => {
      if (!transcript) return;
      const tpl = overrideTemplateId ?? templateId;
      setBusyAction("enhance");
      showToast(null);
      try {
        await updateTranscript({
          id: transcript.id,
          title,
          manual_notes: manual,
          transcript_text: text,
          template_id: tpl,
          attendees,
          folder_id: folderId || undefined,
          clear_folder: folderId === "",
        });
        const t = await enhanceNotes(transcript.id, settings.default_model);
        setAiAdditions(t.ai_additions);
        setTasks(parseTasks(t.tasks_json));
        onUpdated(t);
        showToast(
          `Enhanced locally with ${settings.default_model}.`,
          "success",
        );
        try {
          await runAutoShareIfConfigured(transcript.id, (shareMsg) =>
            showToast(`Enhanced. ${shareMsg}`, "success"),
          );
        } catch {
          /* optional */
        }
      } catch (e) {
        showToast(formatInvokeError(e), "error");
      } finally {
        setBusyAction(null);
      }
    },
    [transcript, templateId, title, manual, text, attendees, folderId, settings.default_model, onUpdated],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persistNow();
      } else if (e.key.toLowerCase() === "e" && !activeRecording && transcript) {
        e.preventDefault();
        void enhance();
      } else if (e.key === "/") {
        e.preventDefault();
        askInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [persistNow, enhance, activeRecording, transcript]);

  if (!transcript) {
    return (
      <div className="detail-empty">
        <NoteStackMark size={44} variant="light" />
        <h2 className="ns-serif">
          Meeting notes that <em>never</em> leave your Mac.
        </h2>
        <p>
          Start recording quietly with no meeting bot, or open a blank note to jot an
          agenda before your next call. Everything stays local with Ollama.
        </p>
        <div className="row" style={{ marginTop: "1.25rem" }}>
          <button type="button" className="accent" onClick={() => onStartRecording()}>
            Start recording
          </button>
          <button type="button" className="secondary" onClick={onNewBlankNote}>
            New blank note
          </button>
        </div>

        {upcomingEvents.length > 0 && (
          <div className="empty-upcoming-card">
            <p className="ns-kicker" style={{ marginBottom: "0.6rem" }}>
              <span className="ns-kicker-num">Coming up</span>
              <span>—</span>
              <span>Your calendar</span>
            </p>
            <ul className="event-list" style={{ margin: 0 }}>
              {upcomingEvents.slice(0, 3).map((ev) => (
                <li key={ev.id}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: "0.86rem", display: "block" }}>
                      {ev.title}
                    </strong>
                    <span className="mono muted">
                      {new Date(ev.starts_at).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}{" "}
                      · {ev.duration_minutes}m
                      {ev.attendees ? ` · ${ev.attendees.split(",")[0]}` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="sm"
                    onClick={() =>
                      onStartRecording({
                        title: ev.title,
                        attendees: ev.attendees,
                      })
                    }
                  >
                    Take notes
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }

  const isLive = Boolean(activeRecording);
  const initials = attendeeInitials(attendees);
  const currentTemplateLabel =
    templates.find((t) => t.id === templateId)?.label ?? "General meeting";

  const toggleTask = (index: number) => {
    const next = tasks.map((item, idx) =>
      idx === index ? { ...item, done: !item.done } : item,
    );
    setTasks(next);
    void persistNow({ tasks: next });
  };

  const addTask = () => {
    const clean = newTaskTitle.trim();
    if (!clean) return;
    const next: MeetingTask[] = [
      ...tasks,
      { title: clean, assignee: null, done: false },
    ];
    setTasks(next);
    setNewTaskTitle("");
    void persistNow({ tasks: next });
  };

  const transcribeFromAudio = async () => {
    if (!transcript.audio_path) {
      showToast("No saved audio file for this meeting.", "info");
      return;
    }
    setBusyAction("transcribe");
    showToast(null);
    try {
      const t = await transcribeRecordingAudio(
        transcript.id,
        settings.transcription_model,
      );
      setText(t.transcript_text);
      onUpdated(t);
      showToast("Transcript generated on device.", "success");
    } catch (e) {
      showToast(formatInvokeError(e), "error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAudioOnly = async () => {
    if (!transcript.audio_path) return;
    setBusyAction("strip");
    try {
      const t = await stripAudioAfterTranscribe(transcript.id);
      onUpdated(t);
      showToast("Audio file deleted. Transcript and notes preserved.", "success");
    } catch (e) {
      showToast(formatInvokeError(e), "error");
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstantSummary = async () => {
    setBusyAction("summary");
    showToast(null);
    try {
      await persistNow();
      const t = await generateInstantSummary(
        transcript.id,
        settings.default_model,
      );
      setInstant(t.instant_summary);
      onUpdated(t);
      showToast("Instant summary updated.", "success");
    } catch (e) {
      showToast(formatInvokeError(e), "error");
    } finally {
      setBusyAction(null);
    }
  };

  const runRecipe = async (recipe: MeetingRecipe) => {
    setAskBusy(true);
    const userMsg: ChatMessage = { role: "user", content: `Recipe: ${recipe.label}` };
    setChatThread((prev) => [...prev, userMsg]);
    try {
      await persistNow();
      const reply = await runMeetingRecipe(
        transcript.id,
        recipe.prompt,
        settings.default_model,
      );
      setChatThread((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (e) {
      setChatThread((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${formatInvokeError(e)}` },
      ]);
    } finally {
      setAskBusy(false);
    }
  };

  const submitAsk = async () => {
    const q = askInput.trim();
    if (!q || askBusy) return;
    setAskInput("");
    setAskBusy(true);
    const historySnapshot = [...chatThread];
    setChatThread((prev) => [...prev, { role: "user", content: q }]);
    try {
      await persistNow();
      const reply = await askMeetingChat(
        transcript.id,
        q,
        historySnapshot,
        settings.default_model,
      );
      setChatThread((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (e) {
      setChatThread((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${formatInvokeError(e)}` },
      ]);
    } finally {
      setAskBusy(false);
    }
  };

  const effectiveTab: NoteTab = isLive ? "split" : tab;
  const showTranscriptPane = effectiveTab === "split" || effectiveTab === "transcript";
  const showNotesPane =
    effectiveTab === "split" || effectiveTab === "enhanced" || effectiveTab === "notes";

  return (
    <div className="note-workspace">
      <header className="note-header">
        <div className="note-header-top">
          <input
            className="note-title-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleAutoSave({ title: e.target.value });
            }}
            placeholder="Untitled meeting"
            aria-label="Meeting title"
          />
          <div className="row tight" style={{ flexShrink: 0 }}>
            {isLive && activeRecording ? (
              <>
                <span className={`recording-pill${activeRecording.paused ? " paused" : ""}`}>
                  {activeRecording.paused ? "Paused" : "Rec"}{" "}
                  {formatDuration(activeRecording.elapsedMs) || "0:00"}
                </span>
                <div className="audio-meter rec" aria-hidden>
                  {[0.4, 0.8, 1, 0.65, 0.45].map((mult, idx) => (
                    <span
                      key={idx}
                      style={{
                        height: `${Math.max(3, Math.round(activeRecording.audioLevel * mult * 14))}px`,
                      }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="secondary sm"
                  onClick={activeRecording.onTogglePause}
                >
                  {activeRecording.paused ? "Resume" : "Pause"}
                </button>
                <button
                  type="button"
                  className="danger-btn sm"
                  onClick={activeRecording.onStop}
                >
                  End meeting
                </button>
              </>
            ) : (
              <>
                {saveState === "saving" && (
                  <span className="mono muted">Saving…</span>
                )}
                {saveState === "saved" && (
                  <span className="mono muted">Saved</span>
                )}
                <button
                  type="button"
                  className="secondary sm"
                  disabled={Boolean(busyAction)}
                  onClick={() => onStartRecording({ existingTranscript: transcript })}
                  title="Record audio directly into this note"
                >
                  ● Record
                </button>
                <button
                  type="button"
                  className="accent sm"
                  disabled={Boolean(busyAction)}
                  onClick={() => void enhance()}
                >
                  {busyAction === "enhance"
                    ? "Enhancing…"
                    : aiAdditions.trim()
                      ? "✦ Re-enhance"
                      : "✦ Enhance notes"}
                </button>
                <ShareMenu
                  transcript={transcript}
                  settings={settings}
                  onMessage={(m) => showToast(m, "info")}
                  disabled={Boolean(busyAction)}
                />
              </>
            )}
          </div>
        </div>

        <div className="note-meta-bar">
          <span>
            {new Date(transcript.created_at).toLocaleString([], {
              weekday: "short",
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </span>
          {transcript.duration_ms ? (
            <span>· {formatDuration(transcript.duration_ms)}</span>
          ) : null}

          <select
            className="note-meta-select"
            aria-label="Meeting template"
            value={templateId}
            onChange={(e) => {
              const nextTpl = e.target.value;
              setTemplateId(nextTpl);
              void persistNow({ templateId: nextTpl });
            }}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                Template: {t.label}
              </option>
            ))}
          </select>

          <select
            className="note-meta-select"
            aria-label="Folder"
            value={folderId}
            onChange={(e) => {
              const nextF = e.target.value;
              setFolderId(nextF);
              void persistNow({ folderId: nextF });
            }}
          >
            <option value="">No folder</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                Folder: {f.name}
              </option>
            ))}
          </select>

          <span className="row tight">
            {initials.length > 0 && (
              <span className="attendee-avatars" aria-hidden>
                {initials.map((init, i) => (
                  <span key={`${init}-${i}`} className="attendee-avatar">
                    {init}
                  </span>
                ))}
              </span>
            )}
            <input
              className="note-attendees-input"
              value={attendees}
              onChange={(e) => {
                setAttendees(e.target.value);
                scheduleAutoSave({ attendees: e.target.value });
              }}
              placeholder="+ Add attendees (comma-separated)"
              aria-label="Meeting attendees"
            />
          </span>
        </div>

        <div className="note-toolbar">
          {!isLive ? (
            <div className="segmented" role="tablist" aria-label="Note layout">
              {(
                [
                  ["split", "Split view"],
                  ["enhanced", "Enhanced"],
                  ["notes", "My notes"],
                  ["transcript", "Transcript"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === id}
                  className={effectiveTab === id ? "active" : ""}
                  onClick={() => setTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="row tight">
              <span className="mono muted">Live split notepad</span>
              <select
                className="note-meta-select"
                value={peekTranscriptId ?? ""}
                onChange={(e) => onPeek(e.target.value || null)}
                aria-label="Glance at a past note"
              >
                <option value="">Glance at another note…</option>
                {allTranscripts
                  .filter((t) => t.id !== transcript.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {!isLive && (
            <div className="row tight">
              <button
                type="button"
                className="ghost sm"
                disabled={Boolean(busyAction)}
                onClick={() => void handleInstantSummary()}
              >
                {busyAction === "summary" ? "Summarizing…" : "Quick summary"}
              </button>
              {transcript.audio_path && (
                <>
                  <button
                    type="button"
                    className="ghost sm"
                    disabled={Boolean(busyAction)}
                    onClick={() => void transcribeFromAudio()}
                  >
                    {busyAction === "transcribe" ? "Transcribing…" : "Re-transcribe audio"}
                  </button>
                  <button
                    type="button"
                    className="ghost sm"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleDeleteAudioOnly()}
                    title="Delete the audio file on disk while keeping transcript and notes"
                  >
                    Delete audio
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <div className={`note-body${effectiveTab === "split" ? " split" : ""}`}>
        {showTranscriptPane && (
          <section className="note-pane note-pane--transcript">
            <div className="note-pane-head">
              <span>{isLive ? "Live transcript" : "Transcript"}</span>
              <span>{settings.transcription_model || "gemma4:e4b"} · on device</span>
            </div>

            {peek && peek.id !== transcript.id && (
              <aside className="peek-panel">
                <header>
                  <strong style={{ fontSize: "0.82rem" }}>Glance: {peek.title}</strong>
                  <button
                    type="button"
                    className="ghost sm"
                    onClick={() => onPeek(null)}
                  >
                    Close
                  </button>
                </header>
                <p className="muted small" style={{ margin: 0 }}>
                  {peek.instant_summary || peek.ai_additions.slice(0, 260) || peek.manual_notes.slice(0, 260)}
                </p>
              </aside>
            )}

            {text.trim() ? (
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
                <FormattedTranscript text={text} compact={isLive} />
              </div>
            ) : (
              <p className="muted small" style={{ margin: "0 0 0.75rem" }}>
                {isLive
                  ? "Listening on your Mac… transcript chunks appear every ~10 seconds."
                  : "No transcript yet. Record audio or paste a transcript below."}
              </p>
            )}

            {!isLive && effectiveTab === "transcript" && (
              <label style={{ marginTop: "1rem" }}>
                Edit or paste transcript
                <textarea
                  rows={10}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    scheduleAutoSave({ text: e.target.value });
                  }}
                  placeholder="Paste meeting transcript text here, then click Enhance notes…"
                />
              </label>
            )}
          </section>
        )}

        {showNotesPane && (
          <section className="note-pane">
            <div className="note-pane-head">
              <span>
                {effectiveTab === "enhanced"
                  ? "Enhanced notes"
                  : effectiveTab === "notes"
                    ? "Your notes"
                    : "Your notes & AI"}
              </span>
              <span>Template · {currentTemplateLabel}</span>
            </div>

            {message && (
              <p className={`status status--${messageKind}`} style={{ marginTop: 0, marginBottom: "0.85rem" }}>
                {message}
              </p>
            )}

            {instant && !isLive && effectiveTab !== "notes" && (
              <div className="my-notes-callout" style={{ borderColor: "var(--ns-accent-soft)", background: "var(--ns-accent-soft)" }}>
                <span className="ns-kicker" style={{ color: "var(--ns-accent)" }}>
                  Instant recap
                </span>
                <MarkdownNote content={instant} />
              </div>
            )}

            {(effectiveTab === "notes" || effectiveTab === "split" || isLive) && (
              <textarea
                className="notes-editor"
                rows={isLive || effectiveTab === "notes" ? 14 : 6}
                value={manual}
                onChange={(e) => {
                  const val = e.target.value;
                  setManual(val);
                  if (activeRecording) {
                    activeRecording.onManualNotesChange(val);
                  } else {
                    scheduleAutoSave({ manual: val });
                  }
                }}
                placeholder={"Jot rough bullets while you listen…\n- Key decisions\n- Names & dates\n- Follow-ups"}
                autoFocus={isLive}
              />
            )}

            {!isLive && effectiveTab !== "notes" && (
              <>
                {effectiveTab === "enhanced" && manual.trim() && (
                  <div className="my-notes-callout">
                    <span className="ns-kicker">Your original bullets</span>
                    <pre>{manual}</pre>
                  </div>
                )}

                <div className="ns-enhance-row">
                  <button
                    type="button"
                    className={aiAdditions.trim() ? "secondary sm" : "accent sm"}
                    disabled={Boolean(busyAction)}
                    onClick={() => void enhance()}
                  >
                    {busyAction === "enhance"
                      ? "Enhancing…"
                      : aiAdditions.trim()
                        ? "✦ Re-enhance with template"
                        : "✦ Enhance notes"}
                  </button>
                  <span className="mono muted">
                    {busyAction === "enhance" ? (
                      <span className="ns-shimmer">
                        Merging with transcript · {settings.default_model}
                      </span>
                    ) : aiAdditions.trim() ? (
                      `${settings.default_model} · localhost`
                    ) : (
                      "Merges your bullets with the transcript locally"
                    )}
                  </span>
                  {aiAdditions.trim() && (
                    <button
                      type="button"
                      className="ghost sm"
                      style={{ marginLeft: "auto" }}
                      onClick={() => setEditRawEnhanced((v) => !v)}
                    >
                      {editRawEnhanced ? "Preview" : "Edit markdown"}
                    </button>
                  )}
                </div>

                {aiAdditions.trim() ? (
                  editRawEnhanced ? (
                    <textarea
                      rows={12}
                      value={aiAdditions}
                      onChange={(e) => {
                        setAiAdditions(e.target.value);
                        scheduleAutoSave({ aiAdditions: e.target.value });
                      }}
                    />
                  ) : (
                    <MarkdownNote content={aiAdditions} />
                  )
                ) : (
                  <p className="muted small" style={{ margin: 0 }}>
                    Click <strong>Enhance notes</strong> (or press <kbd className="kbd">⌘E</kbd>) to expand your shorthand notes with transcript context using {settings.default_model}.
                  </p>
                )}

                <section className="inline-tasks">
                  <div className="row between">
                    <span className="ns-kicker">
                      <span className="ns-kicker-num">Action items</span>
                      <span>·</span>
                      <span>
                        {tasks.filter((t) => !t.done).length} open
                      </span>
                    </span>
                  </div>
                  <ul>
                    {tasks.map((task, idx) => (
                      <li key={idx}>
                        <label className={`task-row${task.done ? " done" : ""}`}>
                          <input
                            type="checkbox"
                            checked={task.done}
                            onChange={() => toggleTask(idx)}
                          />
                          <span>
                            <span className="task-title">{task.title}</span>
                            {task.assignee && (
                              <span className="task-assignee">{task.assignee}</span>
                            )}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div className="row tight" style={{ marginTop: "0.55rem" }}>
                    <input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="+ Add action item…"
                      style={{ marginTop: 0, flex: 1, padding: "0.42rem 0.68rem", fontSize: "0.8rem" }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") addTask();
                      }}
                    />
                    <button
                      type="button"
                      className="secondary sm"
                      disabled={!newTaskTitle.trim()}
                      onClick={addTask}
                    >
                      Add
                    </button>
                  </div>
                </section>
              </>
            )}
          </section>
        )}
      </div>

      {/* Inline Granola Ask & Recipes Dock */}
      {!isLive && (
        <div className="note-ask-dock">
          {chatThread.length > 0 && (
            <div className="ask-thread-drawer">
              <div className="row between">
                <span className="ns-kicker">Ask · this meeting</span>
                <button
                  type="button"
                  className="ghost sm"
                  onClick={() => setChatThread([])}
                >
                  Clear
                </button>
              </div>
              {chatThread.map((msg, idx) => (
                <div key={idx} className={`chat-bubble ${msg.role}`}>
                  {msg.role === "assistant" ? (
                    <>
                      <MarkdownNote content={msg.content} />
                      <div className="row tight" style={{ marginTop: "0.45rem" }}>
                        <button
                          type="button"
                          className="ghost sm"
                          onClick={() => {
                            void navigator.clipboard.writeText(msg.content);
                            showToast("Copied response to clipboard.", "success");
                          }}
                        >
                          Copy
                        </button>
                      </div>
                    </>
                  ) : (
                    msg.content
                  )}
                </div>
              ))}
              {askBusy && (
                <span className="mono small ns-shimmer">
                  Thinking locally with {settings.default_model}…
                </span>
              )}
            </div>
          )}

          <div className="recipe-chips" aria-label="AI Recipes">
            {recipes.map((r) => (
              <button
                key={r.id}
                type="button"
                className="recipe-chip"
                disabled={askBusy}
                title={r.description}
                onClick={() => void runRecipe(r)}
              >
                ✦ {r.label}
              </button>
            ))}
          </div>

          <div className="ask-input-bar">
            <input
              ref={askInputRef}
              value={askInput}
              disabled={askBusy}
              onChange={(e) => setAskInput(e.target.value)}
              placeholder="Ask anything about this meeting… (⌘/)"
              onKeyDown={(e) => {
                if (e.key === "Enter") void submitAsk();
              }}
            />
            <button
              type="button"
              className="sm"
              disabled={askBusy || !askInput.trim()}
              onClick={() => void submitAsk()}
            >
              {askBusy ? "…" : "Ask ↵"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
