import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useMemo, useState } from "react";
import {
  getDataDir,
  ollamaCheckConnection,
  ollamaListModels,
  ollamaPullModel,
  saveSettings,
  setStorageDirectory,
} from "../api";
import { formatInvokeError } from "../lib/errors";
import { isTauriDesktop } from "../lib/platform";
import { allTemplates, normalizeSettings } from "../lib/settings";
import type { AppSettings, OllamaModel } from "../types";

interface Props {
  settings: AppSettings;
  onSettingsChange: (s: AppSettings) => void;
  onRerunOnboarding: () => void;
}

export function SettingsPanel({
  settings,
  onSettingsChange,
  onRerunOnboarding,
}: Props) {
  const [draft, setDraft] = useState(normalizeSettings(settings));
  const [dataDir, setDataDir] = useState<string>("");
  const [installedModels, setInstalledModels] = useState<OllamaModel[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<"info" | "success" | "error">("info");
  const [busy, setBusy] = useState(false);

  const templates = useMemo(() => allTemplates(draft), [draft]);

  useEffect(() => {
    void getDataDir().then(setDataDir).catch(() => {});
    void ollamaListModels(draft.ollama_base_url)
      .then(setInstalledModels)
      .catch(() => {});
  }, [draft.ollama_base_url]);

  const chooseStorageFolder = async () => {
    if (!isTauriDesktop()) return;
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Choose folder for NoteStack data",
      defaultPath: dataDir || undefined,
    });
    if (typeof selected !== "string" || !selected) return;
    setBusy(true);
    setMessage(null);
    try {
      const msg = await setStorageDirectory(selected);
      setDataDir(selected);
      setMessageKind("success");
      setMessage(msg);
    } catch (e) {
      setMessageKind("error");
      setMessage(formatInvokeError(e));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const next = normalizeSettings(draft);
      await saveSettings(next);
      onSettingsChange(next);
      setMessageKind("success");
      setMessage("Settings saved.");
    } catch (e) {
      setMessageKind("error");
      setMessage(formatInvokeError(e));
    } finally {
      setBusy(false);
    }
  };

  const testOllama = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await ollamaCheckConnection(draft.ollama_base_url);
      if (!res.connected) {
        setMessageKind("error");
        setMessage(res.message);
        return;
      }
      const list = await ollamaListModels(draft.ollama_base_url);
      setInstalledModels(list);
      setMessageKind("success");
      setMessage(
        `Connected. Local models: ${list.map((m) => m.name).join(", ") || "(none installed yet)"}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: keyof AppSettings) => {
    setDraft((d) => ({ ...d, [key]: !d[key] }));
  };

  return (
    <div className="panel">
      <div className="row between" style={{ alignItems: "flex-end" }}>
        <div>
          <p className="ns-kicker">
            <span className="ns-kicker-num">Settings</span>
            <span>—</span>
            <span>Local-first preferences</span>
          </p>
          <h2>Preferences</h2>
        </div>
        <div className="row tight">
          <button type="button" className="ghost sm" onClick={onRerunOnboarding}>
            Run setup wizard
          </button>
          <button type="button" className="accent sm" onClick={() => void save()} disabled={busy}>
            Save changes
          </button>
        </div>
      </div>

      {message && (
        <p className={`status status--${messageKind}`} role="status">
          {message}
        </p>
      )}

      <h3>Local AI (Ollama)</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <label>
          Ollama API URL
          <input
            value={draft.ollama_base_url}
            onChange={(e) =>
              setDraft({ ...draft, ollama_base_url: e.target.value })
            }
          />
        </label>
        <div className="row" style={{ gap: "0.75rem" }}>
          <label style={{ flex: 1 }}>
            Notes &amp; Ask model
            <input
              list="ollama-installed-models"
              value={draft.default_model}
              onChange={(e) =>
                setDraft({ ...draft, default_model: e.target.value })
              }
            />
          </label>
          <label style={{ flex: 1 }}>
            Speech model (transcription)
            <input
              list="ollama-installed-models"
              value={draft.transcription_model}
              onChange={(e) =>
                setDraft({ ...draft, transcription_model: e.target.value })
              }
              placeholder="gemma4:e4b"
            />
          </label>
        </div>
        <datalist id="ollama-installed-models">
          {installedModels.map((m) => (
            <option key={m.name} value={m.name} />
          ))}
        </datalist>
        <div className="row tight">
          <button type="button" className="secondary sm" onClick={() => void testOllama()} disabled={busy}>
            Test connection
          </button>
          <button
            type="button"
            className="secondary sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMessage(null);
              try {
                const name = draft.transcription_model || "gemma4:e4b";
                const msg = await ollamaPullModel(name, draft.ollama_base_url);
                setMessageKind("success");
                setMessage(msg || `Pulled ${name}`);
              } catch (e) {
                setMessageKind("error");
                setMessage(formatInvokeError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Pull speech model
          </button>
        </div>
      </div>

      <h3>Meeting capture &amp; enhancement</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.auto_transcribe_on_stop}
          onChange={() => toggle("auto_transcribe_on_stop")}
        />
        Transcribe locally with Ollama (live chunks + final pass when stopped)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.auto_enhance_on_stop}
          onChange={() => toggle("auto_enhance_on_stop")}
        />
        Automatically enhance notes &amp; extract tasks when recording stops
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.auto_instant_summary}
          onChange={() => toggle("auto_instant_summary")}
        />
        Generate instant recap when recording stops
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.delete_audio_after_transcribe}
          onChange={() => toggle("delete_audio_after_transcribe")}
        />
        Delete raw audio after transcription (keep transcript &amp; notes only)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.identify_speakers}
          onChange={() => toggle("identify_speakers")}
        />
        Label speaker turns in transcript (Speaker 1, Speaker 2, …)
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.floating_pane_visible}
          onChange={() => toggle("floating_pane_visible")}
        />
        Show floating Live Assist overlay during calls
      </label>
      <label style={{ marginTop: "0.75rem", maxWidth: "24rem" }}>
        Default meeting template
        <select
          value={draft.default_template_id}
          onChange={(e) =>
            setDraft({ ...draft, default_template_id: e.target.value })
          }
        >
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>

      <h3>Calendar &amp; meeting detection</h3>
      <label>
        Google OAuth client ID (Desktop)
        <input
          value={draft.google_oauth_client_id}
          onChange={(e) =>
            setDraft({ ...draft, google_oauth_client_id: e.target.value })
          }
          placeholder="123456789.apps.googleusercontent.com"
        />
      </label>
      <p className="muted small" style={{ margin: "0.3rem 0 0.7rem" }}>
        Authorized redirect URI: <code className="mono">http://127.0.0.1:14528/oauth2/callback</code>
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.meeting_popup_enabled}
          onChange={() => toggle("meeting_popup_enabled")}
        />
        Prompt to take notes when a calendar event starts or Zoom / Meet / Teams is active
      </label>
      <label style={{ maxWidth: "16rem", marginTop: "0.5rem" }}>
        Reminder lead time (minutes)
        <input
          type="number"
          min={0}
          max={60}
          value={draft.meeting_reminder_minutes}
          onChange={(e) =>
            setDraft({
              ...draft,
              meeting_reminder_minutes: Number(e.target.value) || 0,
            })
          }
        />
      </label>

      <h3>Voice dictation</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={draft.dictation_enabled}
          onChange={() => toggle("dictation_enabled")}
        />
        Enable hold-to-dictate (Fn on Mac / Ctrl+Win on Windows) — copies to clipboard
      </label>

      <h3>Storage on disk</h3>
      <div className="storage-inline">
        <span className="storage-inline-path" title={dataDir}>
          {dataDir || "~/Library/Application Support/NoteStack"}
        </span>
        <button
          type="button"
          className="secondary sm"
          onClick={() => void chooseStorageFolder()}
          disabled={busy}
        >
          Change folder…
        </button>
      </div>
    </div>
  );
}
