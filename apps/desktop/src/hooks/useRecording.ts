import { useCallback, useRef, useState } from "react";
import {
  autoShareMeetingNote,
  createTranscript,
  enhanceNotes,
  generateInstantSummary,
  saveRecordingAudio,
  stripAudioAfterTranscribe,
  transcribeAudioBase64,
  transcribeRecordingAudio,
  updateTranscript,
} from "../api";
import { isTauriDesktop } from "../lib/platform";
import {
  hasSpeakerLabels,
  isJunkTranscriptionLine,
  isUsableLiveTranscript,
  stripJunkTranscript,
} from "../lib/transcriptText";
import {
  createWavCapture,
  MIN_LIVE_RMS,
  MIN_LIVE_WAV_BYTES,
  type WavCaptureHandle,
} from "../lib/wavCapture";
import type { AppSettings, Transcript } from "../types";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

type SpeechRecognitionCtor = new () => SpeechRecognition;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (isTauriDesktop()) return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const LIVE_OLLAMA_INTERVAL_MS = 10_000;
const LIVE_OLLAMA_STOP_WAIT_MS = 8_000;

export type LiveSttMode = "web" | "ollama" | "none";

export interface StartRecordingOptions {
  title?: string;
  existingTranscript?: Transcript;
  folderId?: string | null;
  attendees?: string;
  templateId?: string;
}

export function useRecording(
  settings: AppSettings,
  onSaved: (t: Transcript) => void,
) {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [postProcessing, setPostProcessing] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveText, setLiveText] = useState("");
  const [manualNotes, setManualNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [pendingTitle, setPendingTitle] = useState<string | undefined>();
  const [transcribing, setTranscribing] = useState(false);
  const [liveSttMode, setLiveSttMode] = useState<LiveSttMode>("none");
  const [liveOllamaBusy, setLiveOllamaBusy] = useState(false);

  const liveOllamaBusyRef = useRef(false);
  const pausedRef = useRef(false);
  const wavCaptureRef = useRef<WavCaptureHandle | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const liveOllamaTimerRef = useRef<number | null>(null);
  const elapsedAccumRef = useRef<number>(0);
  const segmentStartRef = useRef<number>(0);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const transcriptRef = useRef<Transcript | null>(null);
  const liveTextRef = useRef("");
  const manualNotesRef = useRef("");
  const liveOllamaSampleCursorRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopLiveOllamaTimer = () => {
    if (liveOllamaTimerRef.current !== null) {
      window.clearInterval(liveOllamaTimerRef.current);
      liveOllamaTimerRef.current = null;
    }
  };

  const stopRecognition = () => {
    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
    }
  };

  const appendLiveTranscript = (piece: string) => {
    const trimmed = piece.trim();
    if (!trimmed || isJunkTranscriptionLine(trimmed)) return;
    setLiveText((prev) => {
      const base = stripJunkTranscript(prev);
      const next = base.trim() ? `${base.trim()}\n${trimmed}` : trimmed;
      liveTextRef.current = next;
      return next;
    });
  };

  const waitForLiveOllamaIdle = async (maxMs: number) => {
    const start = Date.now();
    while (liveOllamaBusyRef.current && Date.now() - start < maxMs) {
      await new Promise((r) => window.setTimeout(r, 80));
    }
  };

  const runLiveOllamaChunk = async () => {
    const capture = wavCaptureRef.current;
    if (!capture || liveOllamaBusyRef.current || pausedRef.current) return;

    const { blob, toSampleIndex, rms } = capture.getWavBlobSince(
      liveOllamaSampleCursorRef.current,
    );
    if (blob.size < MIN_LIVE_WAV_BYTES || rms < MIN_LIVE_RMS) return;

    liveOllamaBusyRef.current = true;
    setLiveOllamaBusy(true);
    try {
      const buffer = await blob.arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);
      const text = await transcribeAudioBase64(
        base64,
        settingsRef.current.transcription_model,
      );
      liveOllamaSampleCursorRef.current = toSampleIndex;
      appendLiveTranscript(text);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (
        msg.includes("404") ||
        msg.toLowerCase().includes("not found") ||
        msg.toLowerCase().includes("model")
      ) {
        setError(
          `Live transcription needs a speech model. Run ollama pull ${settingsRef.current.transcription_model || "gemma4:e4b"} or open Settings.`,
        );
      }
    } finally {
      liveOllamaBusyRef.current = false;
      setLiveOllamaBusy(false);
    }
  };

  const startLiveOllamaLoop = () => {
    liveOllamaSampleCursorRef.current = 0;
    stopLiveOllamaTimer();
    liveOllamaTimerRef.current = window.setInterval(() => {
      void runLiveOllamaChunk();
    }, LIVE_OLLAMA_INTERVAL_MS);
    window.setTimeout(() => void runLiveOllamaChunk(), 5_000);
  };

  const finishAfterStop = async (
    transcriptId: string,
    initial: Transcript,
    hadUsableLiveText: boolean,
    liveTextAtStop: string,
  ) => {
    setPostProcessing(true);
    setTranscribing(true);
    let updated = initial;
    const s = settingsRef.current;

    try {
      const needsSpeakers =
        s.identify_speakers &&
        hadUsableLiveText &&
        !hasSpeakerLabels(liveTextAtStop);
      const shouldTranscribe =
        s.auto_transcribe_on_stop &&
        Boolean(updated.audio_path) &&
        (!hadUsableLiveText || needsSpeakers);
      if (shouldTranscribe) {
        try {
          updated = await transcribeRecordingAudio(
            transcriptId,
            s.transcription_model,
          );
          liveTextRef.current = updated.transcript_text;
          setLiveText(updated.transcript_text);
        } catch (e) {
          const msg =
            e instanceof Error ? e.message : "Transcription failed";
          setError(
            `${msg}. Pull an Ollama speech model (gemma4:e4b) in Settings.`,
          );
        }
      }

      const finalText = updated.transcript_text.trim();

      if (s.auto_instant_summary && (finalText || updated.manual_notes.trim())) {
        try {
          updated = await generateInstantSummary(
            transcriptId,
            s.default_model,
          );
        } catch {
          /* optional */
        }
      }

      if (s.auto_enhance_on_stop && (finalText || updated.manual_notes.trim())) {
        try {
          updated = await enhanceNotes(transcriptId, s.default_model);
          try {
            await autoShareMeetingNote(transcriptId);
          } catch {
            /* optional */
          }
        } catch {
          /* optional */
        }
      }

      if (s.delete_audio_after_transcribe) {
        try {
          updated = await stripAudioAfterTranscribe(transcriptId);
        } catch {
          /* optional */
        }
      }

      onSaved(updated);
    } finally {
      setTranscribing(false);
      setPostProcessing(false);
    }
  };

  const start = useCallback(
    async (input?: string | StartRecordingOptions): Promise<string | null> => {
      const opts: StartRecordingOptions =
        typeof input === "string" ? { title: input } : input ?? {};

      setError(null);
      setPaused(false);
      pausedRef.current = false;
      setAudioLevel(0);

      const initialLive = opts.existingTranscript?.transcript_text ?? "";
      const initialManual = opts.existingTranscript?.manual_notes ?? "";
      setLiveText(initialLive);
      setManualNotes(initialManual);
      liveTextRef.current = initialLive;
      manualNotesRef.current = initialManual;
      setPendingTitle(opts.existingTranscript?.title ?? opts.title);
      setLiveSttMode("none");

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const wavCapture = await createWavCapture(stream);
        wavCaptureRef.current = wavCapture;

        const transcript =
          opts.existingTranscript ??
          (await createTranscript({
            title: opts.title,
            folder_id: opts.folderId ?? undefined,
            attendees: opts.attendees,
            template_id: opts.templateId,
          }));
        transcriptRef.current = transcript;
        setCurrentId(transcript.id);
        onSaved(transcript);

        const SpeechRecognition = getSpeechRecognition();
        const useOllamaLive =
          isTauriDesktop() && settingsRef.current.auto_transcribe_on_stop;

        if (SpeechRecognition) {
          setLiveSttMode("web");
          const recognition = new SpeechRecognition();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = "en-US";
          recognition.onresult = (event: SpeechRecognitionEvent) => {
            if (pausedRef.current) return;
            let interim = "";
            let final = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const piece = event.results[i][0].transcript;
              if (event.results[i].isFinal) final += piece;
              else interim += piece;
            }
            setLiveText((prev) => {
              const base = stripJunkTranscript(prev).split("\n").filter(Boolean);
              if (final && !isJunkTranscriptionLine(final)) base.push(final.trim());
              const line = base.join("\n");
              const next = interim ? `${line}\n${interim}` : line;
              liveTextRef.current = next;
              return next;
            });
          };
          recognition.onerror = () => {
            /* live STT optional */
          };
          recognition.start();
          recognitionRef.current = recognition;
        } else if (useOllamaLive) {
          setLiveSttMode("ollama");
          startLiveOllamaLoop();
        } else {
          setLiveSttMode("none");
        }

        elapsedAccumRef.current = opts.existingTranscript?.duration_ms ?? 0;
        segmentStartRef.current = Date.now();
        setElapsedMs(elapsedAccumRef.current);
        timerRef.current = window.setInterval(() => {
          if (!pausedRef.current) {
            setElapsedMs(
              elapsedAccumRef.current + (Date.now() - segmentStartRef.current),
            );
          }
          setAudioLevel(wavCaptureRef.current?.currentLevel() ?? 0);
        }, 140);
        setRecording(true);
        return transcript.id;
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "Microphone access failed. Check macOS Privacy & Security → Microphone.",
        );
        return null;
      }
    },
    [onSaved],
  );

  const togglePause = useCallback(() => {
    if (!recording) return;
    if (!pausedRef.current) {
      elapsedAccumRef.current += Date.now() - segmentStartRef.current;
      pausedRef.current = true;
      setPaused(true);
      setAudioLevel(0);
      wavCaptureRef.current?.setPaused(true);
    } else {
      segmentStartRef.current = Date.now();
      pausedRef.current = false;
      setPaused(false);
      wavCaptureRef.current?.setPaused(false);
    }
  }, [recording]);

  const stop = useCallback(async () => {
    setRecording(false);
    setPaused(false);
    pausedRef.current = false;
    setAudioLevel(0);
    stopTimer();
    stopLiveOllamaTimer();
    stopRecognition();

    const wavCapture = wavCaptureRef.current;
    const transcript = transcriptRef.current;
    if (!wavCapture || !transcript) return;

    const duration =
      elapsedAccumRef.current +
      (segmentStartRef.current ? Date.now() - segmentStartRef.current : 0);
    const notes = manualNotesRef.current.trim();

    if (liveSttMode === "ollama") {
      await waitForLiveOllamaIdle(LIVE_OLLAMA_STOP_WAIT_MS);
      await runLiveOllamaChunk();
    }

    const text = stripJunkTranscript(liveTextRef.current.trim());
    liveTextRef.current = text;
    setLiveText(text);
    const hadUsableLiveText = isUsableLiveTranscript(text);

    const wavBlob = wavCapture.getFullWavBlob();
    wavCapture.stop();
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    wavCaptureRef.current = null;

    const buffer = await wavBlob.arrayBuffer();
    const base64 = arrayBufferToBase64(buffer);

    let updated = await updateTranscript({
      id: transcript.id,
      transcript_text: text,
      manual_notes: notes,
      duration_ms: duration,
      title: pendingTitle,
    });
    if (isTauriDesktop()) {
      updated = await saveRecordingAudio(transcript.id, base64, "wav");
    }

    onSaved(updated);
    setCurrentId(null);
    setPendingTitle(undefined);
    setLiveSttMode("none");
    transcriptRef.current = null;

    void finishAfterStop(transcript.id, updated, hadUsableLiveText, text);
  }, [onSaved, pendingTitle, liveSttMode]);

  const setManualNotesTracked = (v: string) => {
    manualNotesRef.current = v;
    setManualNotes(v);
  };

  const setLiveTextTracked = (v: string) => {
    const cleaned = stripJunkTranscript(v);
    liveTextRef.current = cleaned;
    setLiveText(cleaned);
  };

  return {
    recording,
    paused,
    togglePause,
    audioLevel,
    postProcessing,
    transcribing,
    elapsedMs,
    liveText,
    setLiveText: setLiveTextTracked,
    manualNotes,
    setManualNotes: setManualNotesTracked,
    error,
    clearError: () => setError(null),
    currentId,
    liveSttMode,
    liveOllamaBusy,
    start,
    stop,
  };
}
