import { invoke } from "@tauri-apps/api/core";
import { isTauriDesktop } from "./lib/platform";
import { normalizeSettings } from "./lib/settings";
import type {
  AppSettings,
  ChatMessage,
  Folder,
  ForegroundMeeting,
  GoogleCalendarStatus,
  HardwareHints,
  OllamaInstallStatus,
  OllamaModel,
  OllamaStatus,
  ShareChannel,
  ShareResult,
  Transcript,
} from "./types";

// ---------- Browser-preview fallback store (never used inside Tauri desktop) ----------

const PREVIEW_SETTINGS_KEY = "notestack_preview_settings_v2";
const PREVIEW_FOLDERS_KEY = "notestack_preview_folders_v2";
const PREVIEW_NOTES_KEY = "notestack_preview_notes_v2";

function seedPreviewFolders(): Folder[] {
  const now = new Date().toISOString();
  return [
    { id: "folder-product", name: "Product", color: "#0f5c4e", created_at: now },
    { id: "folder-customers", name: "Customers", color: "#9a3412", created_at: now },
    { id: "folder-1on1", name: "1:1s", color: "#1e40af", created_at: now },
  ];
}

function seedPreviewTranscripts(): Transcript[] {
  const now = Date.now();
  return [
    {
      id: "demo-weekly-sync",
      title: "Weekly product sync",
      created_at: new Date(now - 3_600_000 * 3).toISOString(),
      updated_at: new Date(now - 3_600_000 * 2).toISOString(),
      transcript_text:
        "Maya: Most of the onboarding drop-off is at the Ollama install step.\n" +
        "Dev: We could detect it is missing and link straight to the download, plus auto-start it when installed.\n" +
        "Maya: Yes. And pre-select Llama 3.2 on 8 GB Macs.\n" +
        "Sam: I can have a build Thursday if design signs off today.\n" +
        "Dev: I will write the hardware check. It is a small change.\n" +
        "Maya: Great — let's ship it in the 0.2 beta.",
      manual_notes:
        "- drop-off @ ollama install\n- auto-pick model by RAM\n- build thurs?",
      ai_additions:
        "## Decisions\n- **Detect missing Ollama** and launch or link straight to the installer during onboarding.\n- **Pre-select Llama 3.2** automatically on 8 GB Macs.\n- Target the **0.2 beta** release.\n\n## Discussion Highlights\n- Onboarding friction clusters around manual Ollama setup; automatic detection removes two manual steps.\n- Design sign-off today unlocks the Thursday beta build.\n\n## Action Items\n- **Dev** — Implement RAM & disk hardware check for the model picker.\n- **Sam** — Cut the 0.2 beta build by Thursday pending design sign-off.\n- **Maya** — Slot onboarding improvements into the 0.2 beta release notes.",
      notes_text: "",
      instant_summary:
        "- Onboarding drop-off happens at Ollama install; adding auto-detect & launch.\n- Pre-selecting Llama 3.2 on 8 GB Macs.\n- Targeting Thursday for the 0.2 beta build.",
      tasks_json: JSON.stringify([
        { title: "Hardware check for the model picker", assignee: "Dev", done: false },
        { title: "Cut beta build by Thursday pending design sign-off", assignee: "Sam", done: false },
        { title: "Slot onboarding fixes into 0.2 beta", assignee: "Maya", done: true },
      ]),
      template_id: "weekly_sync",
      folder_id: "folder-product",
      attendees: "Maya Chen, Dev Patel, Sam Rivera",
      audio_path: null,
      duration_ms: 1_542_000,
      deleted_at: null,
    },
    {
      id: "demo-acme-renewal",
      title: "Acme renewal call",
      created_at: new Date(now - 86_400_000 * 2).toISOString(),
      updated_at: new Date(now - 86_400_000 * 2).toISOString(),
      transcript_text:
        "Jordan: The pilot went well with our design team. If security review clears by end of month we want to expand to three teams.\n" +
        "You: Happy to send over our SOC 2 summary and local-first architecture brief right after this call.\n" +
        "Jordan: Also send SSO pricing in writing so finance can approve.",
      manual_notes: "- pilot expands to 3 teams if security clears\n- send SOC 2 + SSO pricing",
      ai_additions:
        "## Context & Goals\n- Pilot succeeded with Acme's design team; evaluating expansion to 3 teams.\n\n## Commitments & Risks\n- Expansion depends on clearing security review before month-end.\n\n## Next Steps\n- Send SOC 2 summary & local-first architecture brief.\n- Share SSO pricing in writing for finance sign-off.",
      notes_text: "",
      instant_summary:
        "- Pilot expands to 3 teams if security clears this month.\n- Jordan requested SOC 2 summary and written SSO pricing.",
      tasks_json: JSON.stringify([
        { title: "Send SOC 2 summary to Jordan", assignee: "You", done: false },
        { title: "Send SSO pricing in writing", assignee: "You", done: false },
      ]),
      template_id: "customer_call",
      folder_id: "folder-customers",
      attendees: "Jordan Lee, Rachel Kim, Alex Morgan",
      audio_path: null,
      duration_ms: 1_920_000,
      deleted_at: null,
    },
  ];
}

function loadPreviewSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(PREVIEW_SETTINGS_KEY);
    if (raw) return normalizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    /* ignore */
  }
  const soon = new Date(Date.now() + 25 * 60_000).toISOString();
  const later = new Date(Date.now() + 3 * 3_600_000).toISOString();
  const seeded = normalizeSettings({
    onboarding_complete: true,
    calendar_events_json: JSON.stringify([
      {
        id: "cal-1",
        title: "Design review · Onboarding v2",
        starts_at: soon,
        duration_minutes: 30,
        attendees: "Priya Shah, Leo Park",
        conference_type: "meet",
        source: "local",
      },
      {
        id: "cal-2",
        title: "Q3 planning check-in",
        starts_at: later,
        duration_minutes: 45,
        attendees: "Rob Alvarez, Maya Chen",
        conference_type: "zoom",
        source: "local",
      },
    ]),
  });
  localStorage.setItem(PREVIEW_SETTINGS_KEY, JSON.stringify(seeded));
  return seeded;
}

function loadPreviewFolders(): Folder[] {
  try {
    const raw = localStorage.getItem(PREVIEW_FOLDERS_KEY);
    if (raw) return JSON.parse(raw) as Folder[];
  } catch {
    /* ignore */
  }
  const seeded = seedPreviewFolders();
  localStorage.setItem(PREVIEW_FOLDERS_KEY, JSON.stringify(seeded));
  return seeded;
}

function loadPreviewNotes(): Transcript[] {
  try {
    const raw = localStorage.getItem(PREVIEW_NOTES_KEY);
    if (raw) return JSON.parse(raw) as Transcript[];
  } catch {
    /* ignore */
  }
  const seeded = seedPreviewTranscripts();
  localStorage.setItem(PREVIEW_NOTES_KEY, JSON.stringify(seeded));
  return seeded;
}

function savePreviewNotes(notes: Transcript[]) {
  localStorage.setItem(PREVIEW_NOTES_KEY, JSON.stringify(notes));
}

// ---------- Settings & Storage ----------

export async function getSettings(): Promise<AppSettings> {
  if (!isTauriDesktop()) return loadPreviewSettings();
  return invoke("get_settings");
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (!isTauriDesktop()) {
    localStorage.setItem(PREVIEW_SETTINGS_KEY, JSON.stringify(settings));
    return;
  }
  return invoke("save_settings", { settings });
}

export async function getDataDir(): Promise<string> {
  if (!isTauriDesktop()) return "~/Library/Application Support/NoteStack";
  return invoke("get_data_dir");
}

export async function getHardwareHints(): Promise<HardwareHints> {
  if (!isTauriDesktop()) {
    return {
      available_disk_bytes: 120 * 1024 ** 3,
      total_memory_bytes: 16 * 1024 ** 3,
      available_memory_bytes: 10 * 1024 ** 3,
    };
  }
  return invoke("get_hardware_hints");
}

export async function setStorageDirectory(path: string): Promise<string> {
  if (!isTauriDesktop()) return `Using ${path}`;
  return invoke("set_storage_directory", { path });
}

// ---------- Folders ----------

export async function listFolders(): Promise<Folder[]> {
  if (!isTauriDesktop()) return loadPreviewFolders();
  return invoke("list_folders");
}

export async function createFolder(name: string, color?: string): Promise<Folder> {
  if (!isTauriDesktop()) {
    const folders = loadPreviewFolders();
    const f: Folder = {
      id: `folder-${Date.now()}`,
      name: name.trim(),
      color: color || "#0f5c4e",
      created_at: new Date().toISOString(),
    };
    folders.push(f);
    localStorage.setItem(PREVIEW_FOLDERS_KEY, JSON.stringify(folders));
    return f;
  }
  return invoke("create_folder", { args: { name, color } });
}

export async function updateFolder(
  id: string,
  name: string,
  color: string,
): Promise<Folder> {
  if (!isTauriDesktop()) {
    const folders = loadPreviewFolders().map((f) =>
      f.id === id ? { ...f, name: name.trim(), color } : f,
    );
    localStorage.setItem(PREVIEW_FOLDERS_KEY, JSON.stringify(folders));
    return folders.find((f) => f.id === id)!;
  }
  return invoke("update_folder", { args: { id, name, color } });
}

export async function deleteFolder(id: string): Promise<void> {
  if (!isTauriDesktop()) {
    const folders = loadPreviewFolders().filter((f) => f.id !== id);
    localStorage.setItem(PREVIEW_FOLDERS_KEY, JSON.stringify(folders));
    const notes = loadPreviewNotes().map((n) =>
      n.folder_id === id ? { ...n, folder_id: null } : n,
    );
    savePreviewNotes(notes);
    return;
  }
  return invoke("delete_folder", { id });
}

// ---------- Ollama ----------

export async function ollamaIsInstalled(): Promise<OllamaInstallStatus> {
  if (!isTauriDesktop()) {
    return { installed: true, message: "Ollama is installed (preview mode)." };
  }
  return invoke("ollama_is_installed");
}

export async function ollamaInstall(): Promise<string> {
  if (!isTauriDesktop()) return "Ollama ready (preview mode).";
  return invoke("ollama_install");
}

export async function ollamaStart(): Promise<string> {
  if (!isTauriDesktop()) return "Ollama started (preview mode).";
  return invoke("ollama_start");
}

export async function ollamaCheckConnection(
  baseUrl?: string,
): Promise<OllamaStatus> {
  if (!isTauriDesktop()) {
    return { connected: true, message: "Connected to Ollama (preview mode)" };
  }
  return invoke("ollama_check_connection", { baseUrl });
}

export async function ollamaListModels(
  baseUrl?: string,
): Promise<OllamaModel[]> {
  if (!isTauriDesktop()) {
    return [
      { name: "llama3.2:latest", size: 2_000_000_000 },
      { name: "gemma4:e4b", size: 3_200_000_000 },
    ];
  }
  return invoke("ollama_list_models", { baseUrl });
}

export async function ollamaPullModel(
  model: string,
  baseUrl?: string,
): Promise<string> {
  if (!isTauriDesktop()) return `${model} is downloaded and ready to use.`;
  return invoke("ollama_pull_model", { model, baseUrl });
}

export async function ollamaTestModel(
  model: string,
  baseUrl?: string,
): Promise<string> {
  if (!isTauriDesktop()) return "NoteStack connection OK";
  return invoke("ollama_test_model", { model, baseUrl });
}

// ---------- Transcripts ----------

export async function listTranscripts(
  includeDeleted = false,
): Promise<Transcript[]> {
  if (!isTauriDesktop()) {
    const all = loadPreviewNotes();
    return includeDeleted ? all : all.filter((n) => !n.deleted_at);
  }
  return invoke("list_transcripts", { includeDeleted });
}

export async function searchTranscripts(query: string): Promise<Transcript[]> {
  if (!isTauriDesktop()) {
    const q = query.trim().toLowerCase();
    return loadPreviewNotes().filter(
      (n) =>
        !n.deleted_at &&
        (!q ||
          n.title.toLowerCase().includes(q) ||
          n.transcript_text.toLowerCase().includes(q) ||
          n.manual_notes.toLowerCase().includes(q) ||
          n.ai_additions.toLowerCase().includes(q) ||
          n.attendees.toLowerCase().includes(q)),
    );
  }
  return invoke("search_transcripts", { query });
}

export async function createTranscript(
  options?:
    | string
    | {
        title?: string;
        transcript_text?: string;
        manual_notes?: string;
        template_id?: string;
        folder_id?: string | null;
        attendees?: string;
      },
  transcriptText?: string,
): Promise<Transcript> {
  const args =
    typeof options === "string"
      ? { title: options, transcript_text: transcriptText }
      : {
          title: options?.title,
          transcript_text: options?.transcript_text ?? transcriptText,
          manual_notes: options?.manual_notes,
          template_id: options?.template_id,
          folder_id: options?.folder_id ?? undefined,
          attendees: options?.attendees,
        };

  if (!isTauriDesktop()) {
    const now = new Date().toISOString();
    const notes = loadPreviewNotes();
    const t: Transcript = {
      id: `note-${Date.now()}`,
      title: args.title?.trim() || "Untitled meeting",
      created_at: now,
      updated_at: now,
      transcript_text: args.transcript_text || "",
      notes_text: "",
      manual_notes: args.manual_notes || "",
      ai_additions: "",
      instant_summary: "",
      tasks_json: "[]",
      template_id: args.template_id || "general",
      folder_id: args.folder_id || null,
      attendees: args.attendees || "",
      audio_path: null,
      duration_ms: null,
      deleted_at: null,
    };
    notes.unshift(t);
    savePreviewNotes(notes);
    return t;
  }
  return invoke("create_transcript", { args });
}

export async function updateTranscript(args: {
  id: string;
  title?: string;
  transcript_text?: string;
  notes_text?: string;
  manual_notes?: string;
  ai_additions?: string;
  instant_summary?: string;
  tasks_json?: string;
  template_id?: string;
  folder_id?: string;
  clear_folder?: boolean;
  attendees?: string;
  duration_ms?: number;
}): Promise<Transcript> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes();
    const idx = notes.findIndex((n) => n.id === args.id);
    if (idx === -1) throw new Error("transcript not found");
    const cur = notes[idx];
    const next: Transcript = {
      ...cur,
      title: args.title ?? cur.title,
      transcript_text: args.transcript_text ?? cur.transcript_text,
      notes_text: args.notes_text ?? cur.notes_text,
      manual_notes: args.manual_notes ?? cur.manual_notes,
      ai_additions: args.ai_additions ?? cur.ai_additions,
      instant_summary: args.instant_summary ?? cur.instant_summary,
      tasks_json: args.tasks_json ?? cur.tasks_json,
      template_id: args.template_id ?? cur.template_id,
      folder_id: args.clear_folder
        ? null
        : args.folder_id !== undefined
          ? args.folder_id || null
          : cur.folder_id,
      attendees: args.attendees ?? cur.attendees,
      duration_ms: args.duration_ms ?? cur.duration_ms,
      updated_at: new Date().toISOString(),
    };
    notes[idx] = next;
    savePreviewNotes(notes);
    return next;
  }
  return invoke("update_transcript", { args });
}

export async function deleteTranscript(id: string): Promise<void> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes().map((n) =>
      n.id === id ? { ...n, deleted_at: new Date().toISOString() } : n,
    );
    savePreviewNotes(notes);
    return;
  }
  return invoke("delete_transcript", { id });
}

export async function restoreTranscript(id: string): Promise<void> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes().map((n) =>
      n.id === id ? { ...n, deleted_at: null } : n,
    );
    savePreviewNotes(notes);
    return;
  }
  return invoke("restore_transcript", { id });
}

export async function purgeTranscript(id: string): Promise<void> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes().filter((n) => n.id !== id);
    savePreviewNotes(notes);
    return;
  }
  return invoke("purge_transcript", { id });
}

export async function saveRecordingAudio(
  transcriptId: string,
  audioBase64: string,
  extension?: string,
): Promise<Transcript> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes();
    const cur = notes.find((n) => n.id === transcriptId);
    if (!cur) throw new Error("transcript not found");
    return cur;
  }
  return invoke("save_recording_audio", {
    args: {
      transcript_id: transcriptId,
      audio_base64: audioBase64,
      extension,
    },
  });
}

export async function stripAudioAfterTranscribe(
  transcriptId: string,
): Promise<Transcript> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes();
    const cur = notes.find((n) => n.id === transcriptId);
    if (!cur) throw new Error("transcript not found");
    return cur;
  }
  return invoke("strip_audio_after_transcribe", { transcriptId });
}

export async function transcribeRecordingAudio(
  transcriptId: string,
  model?: string,
): Promise<Transcript> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes();
    const cur = notes.find((n) => n.id === transcriptId);
    if (!cur) throw new Error("transcript not found");
    return cur;
  }
  return invoke("transcribe_recording_audio", {
    transcriptId,
    model,
  });
}

export async function transcribeAudioBase64(
  audioBase64: string,
  model?: string,
): Promise<string> {
  if (!isTauriDesktop()) return "";
  return invoke("transcribe_audio_base64", {
    args: {
      audio_base64: audioBase64,
      model,
    },
  });
}

// ---------- AI Notes, Recipes & Chat ----------

export async function generateNotes(
  transcriptId: string,
  model?: string,
): Promise<Transcript> {
  if (!isTauriDesktop()) return enhanceNotes(transcriptId, model);
  return invoke("generate_notes_from_transcript", {
    transcriptId,
    model,
  });
}

export async function enhanceNotes(
  transcriptId: string,
  model?: string,
): Promise<Transcript> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes();
    const idx = notes.findIndex((n) => n.id === transcriptId);
    if (idx === -1) throw new Error("transcript not found");
    const cur = notes[idx];
    const enhanced =
      cur.ai_additions ||
      `## Summary\n- Merged your notes with the local transcript for **${cur.title}**.\n\n## Key Decisions\n- Confirmed local-first rollout plan.\n\n## Action Items\n- Follow up with attendees on open items.`;
    const next = { ...cur, ai_additions: enhanced, updated_at: new Date().toISOString() };
    notes[idx] = next;
    savePreviewNotes(notes);
    return next;
  }
  return invoke("enhance_notes_for_transcript", {
    transcriptId,
    model,
  });
}

export async function generateInstantSummary(
  transcriptId: string,
  model?: string,
): Promise<Transcript> {
  if (!isTauriDesktop()) {
    const notes = loadPreviewNotes();
    const idx = notes.findIndex((n) => n.id === transcriptId);
    if (idx === -1) throw new Error("transcript not found");
    const cur = notes[idx];
    const next = {
      ...cur,
      instant_summary:
        cur.instant_summary ||
        `- Quick recap for ${cur.title} generated locally on device.`,
    };
    notes[idx] = next;
    savePreviewNotes(notes);
    return next;
  }
  return invoke("generate_instant_summary", {
    transcriptId,
    model,
  });
}

export async function runMeetingRecipe(
  transcriptId: string,
  recipePrompt: string,
  model?: string,
): Promise<string> {
  if (!isTauriDesktop()) {
    const note = loadPreviewNotes().find((n) => n.id === transcriptId);
    return `### Recipe output · ${note?.title ?? "Meeting"}\n\nGenerated locally from your notes and transcript.\n\n- Key alignment captured and ready to share.\n- Next steps assigned to owners.`;
  }
  return invoke("run_meeting_recipe", {
    args: {
      transcript_id: transcriptId,
      recipe_prompt: recipePrompt,
      model,
    },
  });
}

export async function askMeetingChat(
  transcriptId: string,
  question: string,
  history: ChatMessage[] = [],
  model?: string,
): Promise<string> {
  if (!isTauriDesktop()) {
    const note = loadPreviewNotes().find((n) => n.id === transcriptId);
    return `From **${note?.title ?? "this meeting"}**: based on your notes and transcript, "${question}" relates to the decisions and next steps captured above.`;
  }
  return invoke("ask_meeting_chat", {
    args: {
      transcript_id: transcriptId,
      question,
      history,
      model,
    },
  });
}

export async function askMeetingsChat(
  question: string,
  options?: {
    folderId?: string | null;
    history?: ChatMessage[];
    model?: string;
  },
): Promise<string> {
  if (!isTauriDesktop()) {
    return `Searched your local meeting archive for "${question}". Relevant mentions appear in **Weekly product sync** and **Acme renewal call**.`;
  }
  return invoke("ask_meetings_chat", {
    args: {
      question,
      folder_id: options?.folderId || undefined,
      history: options?.history ?? [],
      model: options?.model,
    },
  });
}

export async function askAcrossMeetings(
  question: string,
  model?: string,
): Promise<string> {
  return askMeetingsChat(question, { model });
}

export async function generateDailyDigest(model?: string): Promise<string> {
  if (!isTauriDesktop()) {
    return "## Daily Digest\n\n### Highlights\n- **Weekly product sync**: Aligned on smoother Ollama onboarding and Thursday 0.2 beta.\n- **Acme renewal call**: Pilot expansion to 3 teams pending security review.\n\n### Open Action Items\n- Dev — Hardware check for model picker\n- You — Send SOC 2 summary & SSO pricing to Jordan";
  }
  return invoke("generate_daily_digest", { model });
}

export async function generateMeetingPrep(
  eventTitle: string,
  model?: string,
): Promise<string> {
  if (!isTauriDesktop()) {
    return `## Brief: ${eventTitle}\n\n### Context from past meetings\n- Previous discussion highlighted onboarding drop-off at Ollama setup and auto-selecting Llama 3.2 on 8 GB Macs.\n\n### Suggested agenda\n1. Confirm final onboarding flow\n2. Review open action items\n3. Lock release timing`;
  }
  return invoke("generate_meeting_prep", {
    args: { event_title: eventTitle, model },
  });
}

export async function runLiveSkill(
  skill: string,
  transcriptSoFar: string,
  model?: string,
): Promise<string> {
  if (!isTauriDesktop()) {
    return `Live skill (${skill}): Ready when Ollama is running on localhost:11434.`;
  }
  return invoke("run_live_skill", {
    args: {
      skill,
      transcript_so_far: transcriptSoFar,
      model,
    },
  });
}

// ---------- Calendar, Foreground Detection & Connectors ----------

export async function googleCalendarStatus(): Promise<GoogleCalendarStatus> {
  if (!isTauriDesktop()) {
    return {
      connected: false,
      email: null,
      last_sync_at: null,
      client_id_configured: false,
    };
  }
  return invoke("google_calendar_status");
}

export async function googleCalendarConnect(): Promise<GoogleCalendarStatus> {
  if (!isTauriDesktop()) throw new Error("Google Calendar OAuth runs in the desktop app.");
  return invoke("google_calendar_connect");
}

export async function googleCalendarDisconnect(): Promise<GoogleCalendarStatus> {
  if (!isTauriDesktop()) return googleCalendarStatus();
  return invoke("google_calendar_disconnect");
}

export async function googleCalendarSync(): Promise<AppSettings> {
  if (!isTauriDesktop()) return getSettings();
  return invoke("google_calendar_sync");
}

export async function detectForegroundMeeting(): Promise<ForegroundMeeting | null> {
  if (!isTauriDesktop()) return null;
  return invoke("detect_foreground_meeting");
}

export async function shareMeetingNote(
  transcriptId: string,
  channel: ShareChannel,
): Promise<void> {
  if (!isTauriDesktop()) return;
  return invoke("share_meeting_note", {
    transcriptId,
    channel,
  });
}

export async function autoShareMeetingNote(
  transcriptId: string,
): Promise<ShareResult[]> {
  if (!isTauriDesktop()) return [];
  return invoke("auto_share_meeting_note", { transcriptId });
}

export async function testIntegrationConnector(
  channel: ShareChannel | "notion",
): Promise<void> {
  if (!isTauriDesktop()) return;
  return invoke("test_integration_connector", { channel });
}

export async function buildMeetingExportMarkdown(
  transcriptId: string,
): Promise<string> {
  if (!isTauriDesktop()) {
    const t = loadPreviewNotes().find((n) => n.id === transcriptId);
    if (!t) return "";
    return `# ${t.title}\n\n${t.manual_notes}\n\n${t.ai_additions}`;
  }
  return invoke("build_meeting_export_markdown", {
    transcriptId,
  });
}

export async function saveMarkdownFile(
  path: string,
  content: string,
): Promise<void> {
  if (!isTauriDesktop()) return;
  return invoke("save_markdown_file", { path, content });
}
