import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import {
  createFolder,
  createTranscript,
  deleteFolder,
  deleteTranscript,
  getDataDir,
  getSettings,
  listFolders,
  listTranscripts,
  ollamaCheckConnection,
  saveSettings,
  searchTranscripts,
} from "./api";
import { AskMeetingsPanel } from "./components/AskMeetingsPanel";
import { AssistantHub } from "./components/AssistantHub";
import { CommandPalette } from "./components/CommandPalette";
import { ConnectorsPanel } from "./components/ConnectorsPanel";
import { FloatingPane } from "./components/FloatingPane";
import { MeetingPrompt } from "./components/MeetingPrompt";
import { NoteStackLogo } from "./components/NoteStackLogo";
import { NoteStackMark } from "./components/NoteStackMark";
import { OnboardingWizard } from "./components/OnboardingWizard";
import { SettingsPanel } from "./components/SettingsPanel";
import { TasksPanel } from "./components/TasksPanel";
import { TemplatesRecipesPanel } from "./components/TemplatesRecipesPanel";
import { TranscriptDetail } from "./components/TranscriptDetail";
import { TranscriptList } from "./components/TranscriptList";
import { TrashPanel } from "./components/TrashPanel";
import { useDictation } from "./hooks/useDictation";
import { useMeetingAlerts } from "./hooks/useMeetingAlerts";
import { useRecording, type StartRecordingOptions } from "./hooks/useRecording";
import { normalizeSettings, parseCalendarEvents } from "./lib/settings";
import {
  FOLDER_COLORS,
  type AppSettings,
  type Folder,
  type Transcript,
} from "./types";

type View =
  | "main"
  | "ask"
  | "tasks"
  | "library"
  | "assistant"
  | "connectors"
  | "trash"
  | "settings"
  | "onboarding";

function formatElapsed(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function compactPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+/, "~").replace(/^\/home\/[^/]+/, "~");
}

function App() {
  const [view, setView] = useState<View>("main");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [transcripts, setTranscripts] = useState<Transcript[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [addingFolder, setAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [peekId, setPeekId] = useState<string | null>(null);
  const [paneHidden, setPaneHidden] = useState(false);
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [ollamaOnline, setOllamaOnline] = useState<boolean | null>(null);
  const [dataDir, setDataDir] = useState("");

  const refresh = useCallback(async () => {
    const [list, folderList] = await Promise.all([
      search.trim() ? searchTranscripts(search.trim()) : listTranscripts(false),
      listFolders(),
    ]);
    setTranscripts(list);
    setFolders(folderList);
    setSelectedId((prev) => {
      if (prev && list.some((t) => t.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }, [search]);

  const onSaved = useCallback(
    (t: Transcript) => {
      setSelectedId(t.id);
      setTranscripts((prev) => {
        const exists = prev.some((x) => x.id === t.id);
        return exists ? prev.map((x) => (x.id === t.id ? t : x)) : [t, ...prev];
      });
    },
    [],
  );

  const effectiveSettings = settings ?? normalizeSettings({});
  const recording = useRecording(effectiveSettings, onSaved);

  useDictation(effectiveSettings.dictation_enabled);

  const meetingAlerts = useMeetingAlerts(effectiveSettings, {
    recording: recording.recording,
  });

  // Initial load
  useEffect(() => {
    void (async () => {
      const [rawSettings, dir] = await Promise.all([
        getSettings(),
        getDataDir().catch(() => ""),
      ]);
      const s = normalizeSettings(rawSettings);
      setSettings(s);
      setDataDir(dir);
      if (!s.onboarding_complete) setView("onboarding");
      await refresh();
    })();
  }, []);

  // Poll Ollama connection quietly for bottom status bar
  useEffect(() => {
    if (!settings) return;
    let alive = true;
    const probe = async () => {
      const res = await ollamaCheckConnection(settings.ollama_base_url).catch(() => ({
        connected: false,
        message: "",
      }));
      if (alive) setOllamaOnline(res.connected);
    };
    void probe();
    const id = window.setInterval(() => void probe(), 15_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [settings]);

  // Debounced search
  useEffect(() => {
    const t = window.setTimeout(() => {
      void refresh();
    }, 220);
    return () => window.clearTimeout(t);
  }, [search, refresh]);

  const handleNewBlankNote = useCallback(async () => {
    const created = await createTranscript({
      title: "",
      folder_id: activeFolderId,
    });
    setTranscripts((prev) => [created, ...prev]);
    setSelectedId(created.id);
    setView("main");
  }, [activeFolderId]);

  const handleStartRecording = useCallback(
    (opts?: StartRecordingOptions) => {
      setView("main");
      setPaneHidden(false);
      void recording
        .start({
          ...opts,
          folderId: opts?.folderId ?? activeFolderId,
        })
        .then((id) => {
          if (id) setSelectedId(id);
        });
    },
    [recording, activeFolderId],
  );

  // Global keyboard shortcuts (⌘K Command Palette, ⌘N New Note, ⌘⇧R Record/Stop)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        setCmdkOpen((v) => !v);
      } else if (key === "n" && !e.shiftKey) {
        e.preventDefault();
        void handleNewBlankNote();
      } else if (key === "r" && e.shiftKey) {
        e.preventDefault();
        if (recording.recording) {
          void recording.stop();
        } else {
          handleStartRecording();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleNewBlankNote, handleStartRecording, recording]);

  const visibleTranscripts = useMemo(() => {
    if (!activeFolderId) return transcripts;
    return transcripts.filter((t) => t.folder_id === activeFolderId);
  }, [transcripts, activeFolderId]);

  const upcomingEvents = useMemo(() => {
    const events = parseCalendarEvents(effectiveSettings.calendar_events_json);
    const now = Date.now();
    return events
      .filter((e) => new Date(e.starts_at).getTime() >= now - 15 * 60_000)
      .sort(
        (a, b) =>
          new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
      )
      .slice(0, 3);
  }, [effectiveSettings.calendar_events_json]);

  const selected =
    transcripts.find((t) => t.id === selectedId) ??
    visibleTranscripts[0] ??
    null;

  const handleDelete = async (id: string) => {
    await deleteTranscript(id);
    if (selectedId === id) setSelectedId(null);
    await refresh();
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return;
    const color = FOLDER_COLORS[folders.length % FOLDER_COLORS.length];
    const f = await createFolder(name, color);
    setFolders((prev) => [...prev, f].sort((a, b) => a.name.localeCompare(b.name)));
    setNewFolderName("");
    setAddingFolder(false);
    setActiveFolderId(f.id);
  };

  const handleDeleteFolder = async (id: string) => {
    await deleteFolder(id);
    if (activeFolderId === id) setActiveFolderId(null);
    await refresh();
  };

  const persistSettings = async (s: AppSettings) => {
    const next = normalizeSettings(s);
    await saveSettings(next);
    setSettings(next);
  };

  if (!settings) {
    return (
      <div className="app loading">
        <div className="loading-shell">
          <NoteStackMark size={40} variant="light" />
          <p className="mono muted">Loading NoteStack…</p>
        </div>
      </div>
    );
  }

  if (view === "onboarding") {
    return (
      <div className="app">
        <header className="topbar onboarding-topbar">
          <NoteStackLogo height={26} className="brand-logo" />
        </header>
        <main className="page-shell">
          <OnboardingWizard
            settings={settings}
            onComplete={(s) => {
              setSettings(normalizeSettings(s));
              setView("main");
            }}
          />
        </main>
      </div>
    );
  }

  const showPane =
    recording.recording &&
    settings.floating_pane_visible &&
    !paneHidden;

  const activeConnectors = [
    settings.slack_webhook_url.trim(),
    settings.notion_integration_token.trim() && settings.notion_database_id.trim(),
    settings.zapier_webhook_url.trim(),
  ].filter(Boolean).length;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <button
            type="button"
            className="brand-btn"
            onClick={() => setView("main")}
            aria-label="NoteStack home"
          >
            <NoteStackLogo height={24} variant="light" />
          </button>
          {recording.recording && (
            <span className={`recording-pill${recording.paused ? " paused" : ""}`}>
              {recording.paused ? "Paused" : "Rec"} {formatElapsed(recording.elapsedMs)}
            </span>
          )}
        </div>

        <nav className="topnav" aria-label="Primary navigation">
          {(
            [
              ["main", "Notes"],
              ["ask", "Ask"],
              ["tasks", "Tasks"],
              ["library", "Templates"],
              ["assistant", "Calendar"],
              ["connectors", "Connectors"],
              ["settings", "Settings"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={view === id ? "active" : ""}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="topbar-right">
          <button
            type="button"
            className="cmdk-trigger"
            onClick={() => setCmdkOpen(true)}
            title="Command palette"
          >
            <span>Quick jump</span>
            <kbd className="kbd">⌘K</kbd>
          </button>
        </div>
      </header>

      {view === "settings" ? (
        <main className="page-shell">
          <SettingsPanel
            settings={settings}
            onSettingsChange={(s) => void persistSettings(s)}
            onRerunOnboarding={() => setView("onboarding")}
          />
        </main>
      ) : view === "connectors" ? (
        <main className="page-shell">
          <ConnectorsPanel
            settings={settings}
            onSettingsChange={(s) => void persistSettings(s)}
          />
        </main>
      ) : view === "ask" ? (
        <main className="page-shell" style={{ display: "flex", flexDirection: "column" }}>
          <AskMeetingsPanel settings={settings} folders={folders} />
        </main>
      ) : view === "library" ? (
        <main className="page-shell">
          <TemplatesRecipesPanel
            settings={settings}
            onSaveSettings={(s) => void persistSettings(s)}
          />
        </main>
      ) : view === "tasks" ? (
        <main className="page-shell">
          <TasksPanel
            transcripts={transcripts}
            onUpdated={(t) =>
              setTranscripts((prev) => prev.map((x) => (x.id === t.id ? t : x)))
            }
            onOpenTranscript={(id) => {
              setSelectedId(id);
              setView("main");
            }}
          />
        </main>
      ) : view === "trash" ? (
        <main className="page-shell">
          <TrashPanel onRestored={() => void refresh()} />
        </main>
      ) : view === "assistant" ? (
        <main className="page-shell">
          <AssistantHub
            settings={settings}
            transcripts={transcripts}
            onSaveSettings={(s) => void persistSettings(s)}
            onStartRecordingForEvent={(title, attendees) =>
              handleStartRecording({ title, attendees })
            }
          />
        </main>
      ) : (
        <main className="layout">
          <aside className="sidebar">
            <div className="sidebar-actions">
              {!recording.recording ? (
                <button
                  type="button"
                  className="record-btn accent"
                  onClick={() => handleStartRecording()}
                >
                  ● Record note
                </button>
              ) : (
                <button
                  type="button"
                  className="record-btn stop"
                  onClick={() => void recording.stop()}
                >
                  End · {formatElapsed(recording.elapsedMs)}
                </button>
              )}
              <button
                type="button"
                className="secondary sm"
                title="Create blank note (⌘N)"
                onClick={() => void handleNewBlankNote()}
              >
                + Note
              </button>
            </div>

            {(recording.postProcessing || recording.transcribing) && (
              <p className="status status--inline ns-shimmer">
                Finalizing transcript &amp; notes locally…
              </p>
            )}
            {recording.error && (
              <p className="status status--error status--inline">
                {recording.error}
              </p>
            )}

            <div className="sidebar-search">
              <span className="sidebar-search-icon" aria-hidden>
                ⌕
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes, people…"
                aria-label="Search meetings"
              />
            </div>

            {/* Folders section */}
            <div className="sidebar-folders">
              <div className="sidebar-section-head">
                <span className="sidebar-section-label">Folders</span>
                <button
                  type="button"
                  className="icon"
                  style={{ width: "1.4rem", height: "1.4rem", fontSize: "0.9rem" }}
                  title="New folder"
                  onClick={() => setAddingFolder((v) => !v)}
                >
                  +
                </button>
              </div>
              {addingFolder && (
                <div className="folder-inline-form">
                  <input
                    autoFocus
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="Folder name…"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleCreateFolder();
                      if (e.key === "Escape") setAddingFolder(false);
                    }}
                  />
                  <button
                    type="button"
                    className="sm"
                    onClick={() => void handleCreateFolder()}
                  >
                    Add
                  </button>
                </div>
              )}
              <button
                type="button"
                className={`folder-pill${activeFolderId === null ? " active" : ""}`}
                onClick={() => setActiveFolderId(null)}
              >
                <span className="folder-pill-left">
                  <span className="folder-dot" style={{ background: "var(--ns-ink)" }} />
                  <span className="folder-pill-name">All notes</span>
                </span>
                <span className="folder-count">{transcripts.length}</span>
              </button>
              {folders.map((f) => {
                const count = transcripts.filter((t) => t.folder_id === f.id).length;
                return (
                  <div key={f.id} style={{ display: "flex", alignItems: "center", gap: "0.1rem" }}>
                    <button
                      type="button"
                      className={`folder-pill${activeFolderId === f.id ? " active" : ""}`}
                      onClick={() => setActiveFolderId(f.id)}
                    >
                      <span className="folder-pill-left">
                        <span className="folder-dot" style={{ background: f.color }} />
                        <span className="folder-pill-name">{f.name}</span>
                      </span>
                      <span className="folder-count">{count}</span>
                    </button>
                    <button
                      type="button"
                      className="icon danger"
                      style={{ width: "1.35rem", height: "1.35rem", fontSize: "0.75rem" }}
                      title={`Delete folder ${f.name}`}
                      onClick={() => void handleDeleteFolder(f.id)}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Coming Up mini strip */}
            {upcomingEvents.length > 0 && (
              <div className="sidebar-upcoming">
                <span className="sidebar-section-label">Coming up</span>
                {upcomingEvents.slice(0, 1).map((ev) => (
                  <div key={ev.id} className="sidebar-upcoming-item">
                    <div className="sidebar-upcoming-info">
                      <span className="sidebar-upcoming-title">{ev.title}</span>
                      <span className="sidebar-upcoming-time">
                        {new Date(ev.starts_at).toLocaleTimeString([], {
                          hour: "numeric",
                          minute: "2-digit",
                        })}{" "}
                        · {ev.duration_minutes}m
                      </span>
                    </div>
                    <button
                      type="button"
                      className="secondary sm"
                      onClick={() =>
                        handleStartRecording({
                          title: ev.title,
                          attendees: ev.attendees,
                        })
                      }
                    >
                      Notes
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="sidebar-list-wrap">
              <div className="sidebar-section-head">
                <span className="sidebar-section-label">
                  {activeFolderId
                    ? folders.find((f) => f.id === activeFolderId)?.name ?? "Folder"
                    : "Meetings"}
                </span>
              </div>
              <TranscriptList
                items={visibleTranscripts}
                folders={folders}
                selectedId={selected?.id ?? null}
                recordingId={recording.recording ? recording.currentId : null}
                onSelect={setSelectedId}
                onDelete={(id) => void handleDelete(id)}
              />
            </div>

            <footer className="sidebar-footer">
              <button
                type="button"
                className="linkish"
                onClick={() => setView("ask")}
              >
                ✦ Ask archive
              </button>
              <button
                type="button"
                className="linkish"
                onClick={() => setView("trash")}
              >
                Trash
              </button>
            </footer>
          </aside>

          <section className="content">
            <TranscriptDetail
              transcript={selected}
              settings={settings}
              folders={folders}
              upcomingEvents={upcomingEvents}
              allTranscripts={transcripts}
              peekTranscriptId={peekId}
              onPeek={setPeekId}
              onStartRecording={handleStartRecording}
              onNewBlankNote={() => void handleNewBlankNote()}
              activeRecording={
                recording.recording &&
                selected &&
                recording.currentId === selected.id
                  ? {
                      liveText: recording.liveText,
                      manualNotes: recording.manualNotes,
                      elapsedMs: recording.elapsedMs,
                      paused: recording.paused,
                      audioLevel: recording.audioLevel,
                      onLiveTextChange: recording.setLiveText,
                      onManualNotesChange: recording.setManualNotes,
                      onTogglePause: recording.togglePause,
                      onStop: () => void recording.stop(),
                    }
                  : undefined
              }
              onUpdated={(t) => {
                setTranscripts((prev) =>
                  prev.map((x) => (x.id === t.id ? t : x)),
                );
              }}
            />
          </section>
        </main>
      )}

      {/* Website-inspired live local status bar */}
      <footer className="window-status">
        <div className="window-status-group">
          <button
            type="button"
            className="linkish"
            style={{ padding: 0, fontFamily: "inherit", fontSize: "inherit" }}
            onClick={() => setView("settings")}
          >
            <span className={`status-dot${ollamaOnline === false ? " offline" : ""}`}>
              Ollama ·{" "}
              {ollamaOnline === false
                ? "offline (click to configure)"
                : `${settings.ollama_base_url.replace(/^https?:\/\//, "")} · ${settings.default_model}`}
            </span>
          </button>
          <span>
            Uploaded <strong>0 B</strong>
            {activeConnectors > 0
              ? ` · ${activeConnectors} connector${activeConnectors === 1 ? "" : "s"} ready`
              : " · local only"}
          </span>
        </div>
        <span>{compactPath(dataDir || "~/Library/Application Support/NoteStack")}</span>
      </footer>

      {meetingAlerts.alert && !recording.recording && (
        <MeetingPrompt
          alert={meetingAlerts.alert}
          onDismiss={() => meetingAlerts.dismiss(meetingAlerts.alert!.id)}
          onTakeNotes={() => {
            const alert = meetingAlerts.alert!;
            meetingAlerts.dismiss(alert.id);
            handleStartRecording({
              title: alert.title,
              attendees: alert.attendees,
            });
          }}
        />
      )}

      <FloatingPane
        visible={showPane}
        elapsedMs={recording.elapsedMs}
        liveTranscript={recording.liveText}
        manualNotes={recording.manualNotes}
        onManualNotesChange={recording.setManualNotes}
        onLiveTranscriptChange={recording.setLiveText}
        settings={settings}
        onClose={() => setPaneHidden(true)}
      />

      <CommandPalette
        open={cmdkOpen}
        onClose={() => setCmdkOpen(false)}
        transcripts={transcripts}
        folders={folders}
        recording={recording.recording}
        onStartRecording={() => handleStartRecording()}
        onStopRecording={() => void recording.stop()}
        onNewBlankNote={() => void handleNewBlankNote()}
        onSelectTranscript={(id) => setSelectedId(id)}
        onSelectFolder={(fid) => setActiveFolderId(fid)}
        onNavigate={(v) => setView(v as View)}
      />
    </div>
  );
}

export default App;
