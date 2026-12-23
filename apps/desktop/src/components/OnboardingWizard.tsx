import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getDataDir,
  getHardwareHints,
  ollamaCheckConnection,
  ollamaInstall,
  ollamaIsInstalled,
  ollamaListModels,
  ollamaPullModel,
  ollamaStart,
  ollamaTestModel,
  saveSettings,
  setStorageDirectory,
} from "../api";
import { formatInvokeError } from "../lib/errors";
import {
  DEFAULT_SPEECH_MODEL,
  formatDiskGb,
  modelsForHardware,
  TEXT_MODEL_OPTIONS,
  type TextModelOption,
} from "../lib/modelRecommendations";
import { isTauriDesktop } from "../lib/platform";
import { allTemplates, normalizeSettings } from "../lib/settings";
import { createWavCapture, type WavCaptureHandle } from "../lib/wavCapture";
import type {
  AppSettings,
  HardwareHints,
  OllamaModel,
  OllamaPullProgress,
} from "../types";
import { NoteStackLogo } from "./NoteStackLogo";

const STEPS = [
  { num: "01", label: "Welcome" },
  { num: "02", label: "Local AI" },
  { num: "03", label: "Ready" },
] as const;

const DEFAULT_MODEL = "llama3.2";
const PULL_PROGRESS_EVENT = "ollama-pull-progress";

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatBytes(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)} GB`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} MB`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)} KB`;
  return `${n} B`;
}

function pullStatusLabel(status: string): string {
  switch (status) {
    case "pulling manifest":
      return "Fetching model manifest…";
    case "downloading":
      return "Downloading weights…";
    case "verifying sha256 digest":
      return "Verifying integrity…";
    case "writing manifest":
      return "Finalizing model…";
    case "success":
      return "Ready on device";
    default:
      return status.replace(/_/g, " ");
  }
}

function normalizeModelId(name: string): string {
  return name.trim().toLowerCase().replace(/:latest$/, "");
}

function hasModelInstalled(installed: OllamaModel[], target: string): boolean {
  const wanted = normalizeModelId(target);
  return installed.some((m) => normalizeModelId(m.name) === wanted);
}

function fileUrlForPath(path: string) {
  const normalized = path.replace(/\\/g, "/");
  const encoded = normalized
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return normalized.startsWith("/") ? `file://${encoded}` : `file:///${encoded}`;
}

interface Props {
  settings: AppSettings;
  onComplete: (settings: AppSettings) => void;
}

export function OnboardingWizard({ settings, onComplete }: Props) {
  const [step, setStep] = useState(0);
  const [storageDir, setStorageDir] = useState("");
  const [baseUrl, setBaseUrl] = useState(settings.ollama_base_url);
  const [showCustomUrl, setShowCustomUrl] = useState(false);

  const [model, setModel] = useState(settings.default_model || DEFAULT_MODEL);
  const [speechModel, setSpeechModel] = useState(
    settings.transcription_model || DEFAULT_SPEECH_MODEL,
  );
  const [customModel, setCustomModel] = useState(false);

  const [ollamaInstalled, setOllamaInstalled] = useState<boolean | null>(null);
  const [connected, setConnected] = useState(false);
  const [checkingAi, setCheckingAi] = useState(false);
  const [installingOllama, setInstallingOllama] = useState(false);
  const [models, setModels] = useState<OllamaModel[]>([]);
  const [hardware, setHardware] = useState<HardwareHints | null>(null);

  const [downloading, setDownloading] = useState(false);
  const [downloadingModel, setDownloadingModel] = useState<string | null>(null);
  const [pullProgress, setPullProgress] = useState<OllamaPullProgress | null>(null);
  const [downloadStartedAt, setDownloadStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [templateId, setTemplateId] = useState(settings.default_template_id || "general");
  const [autoEnhance, setAutoEnhance] = useState(settings.auto_enhance_on_stop);
  const [deleteAudio, setDeleteAudio] = useState(settings.delete_audio_after_transcribe);

  const [micTesting, setMicTesting] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCaptureRef = useRef<WavCaptureHandle | null>(null);
  const micTimerRef = useRef<number | null>(null);

  const [status, setStatus] = useState<string | null>(null);
  const [statusKind, setStatusKind] = useState<"info" | "success" | "error">("info");
  const [finishing, setFinishing] = useState(false);
  const autoStartTriedRef = useRef(false);

  const templates = useMemo(() => allTemplates(settings), [settings]);

  const hardwareSummary = useMemo(() => {
    if (!hardware) return null;
    return modelsForHardware(hardware);
  }, [hardware]);

  // Load storage directory & hardware hints up front
  useEffect(() => {
    void getDataDir().then(setStorageDir).catch(() => {});
    void getHardwareHints().then(setHardware).catch(() => {});
  }, []);

  // Auto-select recommended text model for hardware
  useEffect(() => {
    if (customModel || !hardwareSummary) return;
    const fitsIds = new Set(hardwareSummary.fits.map((m) => m.id));
    if (hardwareSummary.fits.length > 0 && !fitsIds.has(model)) {
      setModel(hardwareSummary.suggested.id);
    }
  }, [customModel, hardwareSummary, model]);

  // Listen to Ollama pull progress stream in Tauri
  useEffect(() => {
    if (!isTauriDesktop()) return;
    let unlisten: (() => void) | undefined;
    void listen<OllamaPullProgress>(PULL_PROGRESS_EVENT, (event) => {
      setPullProgress(event.payload);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  // Elapsed timer during model downloads
  useEffect(() => {
    if (downloadStartedAt === null) return;
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - downloadStartedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [downloadStartedAt]);

  const stopMicTest = useCallback(() => {
    if (micTimerRef.current !== null) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    micCaptureRef.current?.stop();
    micCaptureRef.current = null;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    setMicTesting(false);
    setMicLevel(0);
  }, []);

  useEffect(() => () => stopMicTest(), [stopMicTest]);

  // Smart Ollama probe: detect install, auto-launch if stopped, list models
  const probeOllama = useCallback(
    async (allowAutoStart = false) => {
      setCheckingAi(true);
      try {
        const inst = await ollamaIsInstalled();
        setOllamaInstalled(inst.installed);
        const conn = await ollamaCheckConnection(baseUrl);
        if (conn.connected) {
          setConnected(true);
          const list = await ollamaListModels(baseUrl).catch(() => []);
          setModels(list);
          return true;
        }
        setConnected(false);
        if (inst.installed && allowAutoStart && !autoStartTriedRef.current) {
          autoStartTriedRef.current = true;
          setStatusKind("info");
          setStatus("Starting Ollama in the background…");
          await ollamaStart().catch(() => {});
        }
        return false;
      } catch {
        setConnected(false);
        return false;
      } finally {
        setCheckingAi(false);
      }
    },
    [baseUrl],
  );

  // When entering Step 2, auto-detect and smoothly poll while waiting for Ollama to start
  useEffect(() => {
    if (step !== 1) return;
    let active = true;
    void probeOllama(true);

    const poll = window.setInterval(() => {
      if (!active || connected || downloading || installingOllama) return;
      void probeOllama(false);
    }, 2200);

    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, [step, connected, downloading, installingOllama, probeOllama]);

  const chooseStorageFolder = async () => {
    if (!isTauriDesktop()) return;
    const selected = await open({
      directory: true,
      multiple: false,
      title: "Choose folder for NoteStack data",
      defaultPath: storageDir || undefined,
    });
    if (typeof selected === "string" && selected.length > 0) {
      try {
        const msg = await setStorageDirectory(selected);
        setStorageDir(selected);
        setStatusKind("success");
        setStatus(msg);
      } catch (e) {
        setStatusKind("error");
        setStatus(formatInvokeError(e));
      }
    }
  };

  const handleInstallOllama = async () => {
    setInstallingOllama(true);
    setStatusKind("info");
    setStatus("Installing Ollama… this runs in the background and takes about a minute.");
    try {
      const msg = await ollamaInstall();
      setStatusKind("success");
      setStatus(msg);
      autoStartTriedRef.current = false;
      await probeOllama(true);
    } catch (e) {
      setStatusKind("error");
      setStatus(formatInvokeError(e));
    } finally {
      setInstallingOllama(false);
    }
  };

  const textReady = connected && hasModelInstalled(models, model);
  const speechReady = connected && hasModelInstalled(models, speechModel);
  const allModelsReady = textReady && speechReady;

  const pullMissingModels = async () => {
    const queue: string[] = [];
    if (!textReady && model.trim()) queue.push(model.trim());
    if (!speechReady && speechModel.trim() && normalizeModelId(speechModel) !== normalizeModelId(model)) {
      queue.push(speechModel.trim());
    }
    if (queue.length === 0) {
      setStep(2);
      return;
    }

    setDownloading(true);
    setStatus(null);
    setDownloadStartedAt(Date.now());
    try {
      for (const name of queue) {
        setDownloadingModel(name);
        setPullProgress(null);
        await ollamaPullModel(name, baseUrl);
        const list = await ollamaListModels(baseUrl).catch(() => []);
        setModels(list);
      }
      setStatusKind("success");
      setStatus("Models downloaded and ready on your Mac.");
    } catch (e) {
      setStatusKind("error");
      setStatus(formatInvokeError(e));
    } finally {
      setDownloading(false);
      setDownloadingModel(null);
      setDownloadStartedAt(null);
      setPullProgress(null);
    }
  };

  const toggleMicTest = async () => {
    if (micTesting) {
      stopMicTest();
      return;
    }
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const cap = await createWavCapture(stream);
      micCaptureRef.current = cap;
      setMicTesting(true);
      setMicReady(true);
      micTimerRef.current = window.setInterval(() => {
        setMicLevel(cap.currentLevel());
      }, 90);
    } catch (e) {
      setMicError(
        e instanceof Error
          ? e.message
          : "Could not access microphone. Check System Settings → Privacy & Security → Microphone.",
      );
    }
  };

  const finishSetup = async (skipAiTest = false) => {
    stopMicTest();
    setFinishing(true);
    setStatus(null);
    try {
      if (!skipAiTest && connected && textReady) {
        setStatusKind("info");
        setStatus(`Verifying ${model} on localhost…`);
        await ollamaTestModel(model, baseUrl).catch(() => {});
      }
      const next = normalizeSettings({
        ...settings,
        ollama_base_url: baseUrl.trim() || "http://localhost:11434",
        default_model: model.trim() || DEFAULT_MODEL,
        transcription_model: speechModel.trim() || DEFAULT_SPEECH_MODEL,
        default_template_id: templateId,
        auto_enhance_on_stop: autoEnhance,
        delete_audio_after_transcribe: deleteAudio,
        onboarding_complete: true,
      });
      await saveSettings(next);
      onComplete(next);
    } catch (e) {
      setStatusKind("error");
      setStatus(formatInvokeError(e));
    } finally {
      setFinishing(false);
    }
  };

  const completed = pullProgress?.completed ?? null;
  const total = pullProgress?.total ?? null;
  const progressPct =
    completed != null && total != null && total > 0
      ? Math.min(100, Math.round((completed / total) * 100))
      : null;

  const optionFits = (opt: TextModelOption) =>
    hardwareSummary?.fits.some((m) => m.id === opt.id) ?? true;

  return (
    <div className="onboarding-wrap">
      <div className="onboarding-card">
        <header className="onboarding-bar">
          <NoteStackLogo height={24} variant="light" />
          <ol className="onboarding-steps" aria-label="Setup progress">
            {STEPS.map((s, idx) => (
              <li
                key={s.num}
                className={idx === step ? "active" : idx < step ? "done" : ""}
              >
                <span>{idx < step ? "✓" : s.num}</span>
                <span>{s.label}</span>
              </li>
            ))}
          </ol>
        </header>

        <div className="onboarding-body">
          {step === 0 && (
            <>
              <div>
                <p className="ns-kicker">
                  <span className="ns-kicker-num">01</span>
                  <span>—</span>
                  <span>Local-first setup</span>
                </p>
                <h1 className="onboarding-hero-title">
                  Meeting notes that <em>never</em> leave your Mac.
                </h1>
              </div>

              <p className="muted" style={{ margin: 0, fontSize: "0.94rem", lineHeight: 1.6 }}>
                Jot rough bullets during calls. NoteStack transcribes locally and merges
                your notes with the transcript using Ollama — no bot, no account, no cloud audio.
              </p>

              <div className="onboarding-pillars">
                <div className="onboarding-pillar">
                  <strong>No meeting bot</strong>
                  <span>Records quietly on your Mac. Works for Zoom, Meet, Teams, and in-person.</span>
                </div>
                <div className="onboarding-pillar">
                  <strong>Audio stays on disk</strong>
                  <span>Stored in a local SQLite database. Delete audio and keep text anytime.</span>
                </div>
                <div className="onboarding-pillar">
                  <strong>AI on localhost</strong>
                  <span>Summaries, Recipes, and Ask run on your own hardware via Ollama.</span>
                </div>
              </div>

              <div className="storage-inline">
                <div style={{ minWidth: 0 }}>
                  <span className="ns-kicker" style={{ display: "block", marginBottom: "0.15rem" }}>
                    Storage folder
                  </span>
                  <span className="storage-inline-path" title={storageDir}>
                    {storageDir || "~/Library/Application Support/NoteStack"}
                  </span>
                </div>
                <div className="row tight" style={{ flexShrink: 0 }}>
                  <button
                    type="button"
                    className="secondary sm"
                    onClick={() => void chooseStorageFolder()}
                  >
                    Change…
                  </button>
                  {storageDir && isTauriDesktop() && (
                    <button
                      type="button"
                      className="ghost sm"
                      onClick={() => void openUrl(fileUrlForPath(storageDir))}
                    >
                      Finder
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div>
                <p className="ns-kicker">
                  <span className="ns-kicker-num">02</span>
                  <span>—</span>
                  <span>Local AI runtime</span>
                </p>
                <h1 className="onboarding-hero-title" style={{ fontSize: "2.1rem" }}>
                  Connect <em>Ollama</em> &amp; pick your models.
                </h1>
              </div>

              <div className="check-list">
                <div className="check-row">
                  <div className="check-row-left">
                    <span className={`check-badge ${ollamaInstalled ? "ok" : ollamaInstalled === false ? "warn" : ""}`}>
                      {ollamaInstalled ? "✓" : ollamaInstalled === false ? "!" : "·"}
                    </span>
                    <div>
                      <strong style={{ fontSize: "0.86rem", display: "block" }}>
                        {ollamaInstalled
                          ? "Ollama installed"
                          : ollamaInstalled === false
                            ? "Ollama not detected"
                            : "Checking for Ollama…"}
                      </strong>
                      <span className="muted small">
                        {ollamaInstalled
                          ? "Runs models privately on your Mac."
                          : "Install automatically or download from ollama.com."}
                      </span>
                    </div>
                  </div>
                  {ollamaInstalled === false && (
                    <div className="row tight">
                      <button
                        type="button"
                        className="accent sm"
                        disabled={installingOllama}
                        onClick={() => void handleInstallOllama()}
                      >
                        {installingOllama ? "Installing…" : "Install Ollama"}
                      </button>
                      <button
                        type="button"
                        className="secondary sm"
                        onClick={() => void openUrl("https://ollama.com/download")}
                      >
                        Download
                      </button>
                    </div>
                  )}
                </div>

                <div className="check-row">
                  <div className="check-row-left">
                    <span className={`check-badge ${connected ? "ok" : "warn"}`}>
                      {connected ? "✓" : "·"}
                    </span>
                    <div>
                      <strong style={{ fontSize: "0.86rem", display: "block" }}>
                        {connected
                          ? `Connected · ${baseUrl.replace(/^https?:\/\//, "")}`
                          : "Waiting for Ollama to start…"}
                      </strong>
                      <span className="muted small">
                        {connected
                          ? `${models.length} local model${models.length === 1 ? "" : "s"} available on this Mac.`
                          : "Open the Ollama app if it hasn't launched yet — we detect it automatically."}
                      </span>
                    </div>
                  </div>
                  <div className="row tight">
                    {!connected && ollamaInstalled && (
                      <button
                        type="button"
                        className="secondary sm"
                        disabled={checkingAi}
                        onClick={() => {
                          autoStartTriedRef.current = false;
                          void probeOllama(true);
                        }}
                      >
                        Start Ollama
                      </button>
                    )}
                    <button
                      type="button"
                      className="ghost sm"
                      onClick={() => setShowCustomUrl((v) => !v)}
                    >
                      URL
                    </button>
                  </div>
                </div>
              </div>

              {showCustomUrl && (
                <label>
                  Ollama API URL
                  <input
                    value={baseUrl}
                    onChange={(e) => {
                      setBaseUrl(e.target.value);
                      setConnected(false);
                    }}
                    placeholder="http://localhost:11434"
                  />
                </label>
              )}

              {connected && (
                <>
                  {hardwareSummary && (
                    <p className="muted small" style={{ margin: 0 }}>
                      Detected <strong>{Math.round(hardwareSummary.ramGbTotal)} GB RAM</strong> &amp;{" "}
                      <strong>{formatDiskGb(hardwareSummary.diskGbFree)}</strong> free disk — recommended{" "}
                      <strong>{hardwareSummary.suggested.label}</strong>.
                    </p>
                  )}

                  <div className="model-grid">
                    {TEXT_MODEL_OPTIONS.slice(0, 4).map((opt) => {
                      const fits = optionFits(opt);
                      const installed = hasModelInstalled(models, opt.id);
                      const selected = !customModel && model === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`model-card${selected ? " selected" : ""}`}
                          disabled={!fits || downloading}
                          onClick={() => {
                            setCustomModel(false);
                            setModel(opt.id);
                          }}
                        >
                          <span className="model-card-head">
                            <span>{opt.label}</span>
                            {installed ? (
                              <span className="badge-pill">Installed</span>
                            ) : opt.id === hardwareSummary?.suggested.id ? (
                              <span className="badge-pill">Suggested</span>
                            ) : null}
                          </span>
                          <span className="model-card-meta">
                            ~{opt.downloadGb} GB · {opt.minRamGb} GB RAM+
                          </span>
                          <span className="model-card-desc">{opt.description}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="row between" style={{ gap: "0.75rem" }}>
                    <label style={{ flex: 1 }}>
                      Speech model (live + final transcript)
                      <select
                        value={speechModel}
                        disabled={downloading}
                        onChange={(e) => setSpeechModel(e.target.value)}
                      >
                        <option value="gemma4:e4b">
                          gemma4:e4b — Best accuracy {hasModelInstalled(models, "gemma4:e4b") ? "(Installed)" : ""}
                        </option>
                        <option value="gemma4:e2b">
                          gemma4:e2b — Lighter &amp; faster {hasModelInstalled(models, "gemma4:e2b") ? "(Installed)" : ""}
                        </option>
                      </select>
                    </label>
                    <label style={{ width: "auto", alignSelf: "flex-end", paddingBottom: "0.35rem" }} className="check">
                      <input
                        type="checkbox"
                        checked={customModel}
                        disabled={downloading}
                        onChange={(e) => setCustomModel(e.target.checked)}
                      />
                      Custom text model
                    </label>
                  </div>

                  {customModel && (
                    <label>
                      Custom Ollama text model
                      <input
                        value={model}
                        disabled={downloading}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="e.g. mistral, llama3.1:8b, qwen2.5:7b"
                      />
                    </label>
                  )}

                  {downloading && downloadingModel && (
                    <div className="download-progress" aria-live="polite">
                      <div className="row between">
                        <span style={{ fontSize: "0.84rem" }}>
                          Downloading <strong>{downloadingModel}</strong>
                        </span>
                        <span className="mono">{formatElapsed(elapsedSec)}</span>
                      </div>
                      <div
                        className={`download-progress-bar${progressPct == null ? " indeterminate" : ""}`}
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPct ?? undefined}
                      >
                        {progressPct != null && (
                          <div
                            className="download-progress-fill"
                            style={{ width: `${progressPct}%` }}
                          />
                        )}
                      </div>
                      <p className="muted small" style={{ margin: 0 }}>
                        {pullProgress
                          ? pullStatusLabel(pullProgress.status)
                          : "Starting download…"}
                        {completed != null && total != null && total > 0 && (
                          <>
                            {" "}
                            · {formatBytes(completed)} / {formatBytes(total)}
                            {progressPct != null ? ` (${progressPct}%)` : ""}
                          </>
                        )}
                      </p>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <p className="ns-kicker">
                  <span className="ns-kicker-num">03</span>
                  <span>—</span>
                  <span>Quick check</span>
                </p>
                <h1 className="onboarding-hero-title" style={{ fontSize: "2.1rem" }}>
                  Test your mic &amp; <em>you’re set.</em>
                </h1>
              </div>

              <div className="check-row">
                <div className="check-row-left" style={{ flex: 1 }}>
                  <span className={`check-badge ${micReady ? "ok" : ""}`}>
                    {micReady ? "✓" : "🎙"}
                  </span>
                  <div style={{ flex: 1 }}>
                    <strong style={{ fontSize: "0.86rem", display: "block" }}>
                      {micTesting
                        ? "Listening — speak a quick phrase"
                        : micReady
                          ? "Microphone permission granted"
                          : "Microphone check (optional)"}
                    </strong>
                    {micTesting ? (
                      <div className="row" style={{ marginTop: "0.35rem" }}>
                        <div className="mic-meter-bar">
                          <div
                            className="mic-meter-fill"
                            style={{ width: `${Math.max(4, Math.round(micLevel * 100))}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="muted small">
                        Grant macOS microphone access now so your first call starts cleanly.
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className={micTesting ? "secondary sm" : "accent sm"}
                  onClick={() => void toggleMicTest()}
                >
                  {micTesting ? "Stop test" : micReady ? "Test again" : "Test mic"}
                </button>
              </div>
              {micError && <p className="error">{micError}</p>}

              <label>
                Default meeting template
                <select
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} — {t.description}
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={autoEnhance}
                    onChange={(e) => setAutoEnhance(e.target.checked)}
                  />
                  Automatically enhance notes &amp; extract tasks when a meeting ends
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={deleteAudio}
                    onChange={(e) => setDeleteAudio(e.target.checked)}
                  />
                  Delete raw audio after transcription (keep transcript &amp; notes only)
                </label>
              </div>
            </>
          )}

          {status && (
            <p className={`status status--${statusKind}`} role="status">
              {status}
            </p>
          )}
        </div>

        <footer className="onboarding-foot">
          <div>
            {step > 0 ? (
              <button
                type="button"
                className="ghost"
                disabled={downloading || finishing}
                onClick={() => {
                  stopMicTest();
                  setStatus(null);
                  setStep((s) => Math.max(0, s - 1));
                }}
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                className="ghost sm"
                onClick={() => void finishSetup(true)}
              >
                Skip setup
              </button>
            )}
          </div>

          <div className="row tight">
            {step === 0 && (
              <button type="button" onClick={() => { setStatus(null); setStep(1); }}>
                Continue →
              </button>
            )}

            {step === 1 && (
              <>
                <button
                  type="button"
                  className="ghost sm"
                  disabled={downloading}
                  onClick={() => {
                    setStatus(null);
                    setStep(2);
                  }}
                >
                  Skip AI for now
                </button>
                {connected && !allModelsReady ? (
                  <button
                    type="button"
                    className="accent"
                    disabled={downloading}
                    onClick={() => void pullMissingModels()}
                  >
                    {downloading ? "Downloading…" : "Download & continue"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={downloading || (!connected && installingOllama)}
                    onClick={() => {
                      setStatus(null);
                      setStep(2);
                    }}
                  >
                    {allModelsReady ? "Continue →" : "Continue without AI"}
                  </button>
                )}
              </>
            )}

            {step === 2 && (
              <button
                type="button"
                className="accent"
                disabled={finishing}
                onClick={() => void finishSetup(false)}
              >
                {finishing ? "Opening NoteStack…" : "Start using NoteStack →"}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
