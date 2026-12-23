use crate::db::{now_iso, Database, Folder, Transcript};
use crate::google_calendar::{self, GoogleCalendarStatus};
use crate::integrations::{
    self, auto_share_after_enhance, test_slack, test_zapier, ShareChannel, ShareResult,
};
use crate::ollama::{
    install_ollama, is_ollama_installed, start_ollama, OllamaClient, OllamaInstallStatus,
};
use crate::state::{write_data_dir_override, AppSettings, AppState};
use crate::system::ForegroundMeeting;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

#[derive(Debug, Serialize)]
pub struct CommandError {
    pub message: String,
}

impl From<String> for CommandError {
    fn from(message: String) -> Self {
        Self { message }
    }
}

fn command_err(message: &str) -> CommandError {
    CommandError {
        message: message.to_string(),
    }
}

fn map_err(e: impl std::fmt::Display) -> CommandError {
    CommandError {
        message: e.to_string(),
    }
}

async fn run_blocking<T, F>(f: F) -> Result<T, CommandError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, CommandError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| command_err(&format!("background task failed: {}", e)))?
}

#[tauri::command]
pub fn get_settings(state: State<Mutex<AppState>>) -> Result<AppSettings, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    Ok(AppSettings::load(&state.db))
}

#[tauri::command]
pub fn save_settings(
    settings: AppSettings,
    state: State<Mutex<AppState>>,
) -> Result<(), CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    settings.save(&state.db).map_err(map_err)?;
    Ok(())
}

#[tauri::command]
pub fn get_data_dir(state: State<Mutex<AppState>>) -> Result<String, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    Ok(state.db.data_dir().to_string_lossy().to_string())
}

#[tauri::command]
pub fn set_storage_directory(
    path: String,
    state: State<Mutex<AppState>>,
) -> Result<String, CommandError> {
    let new_dir = PathBuf::from(path.trim());
    if new_dir.as_os_str().is_empty() {
        return Err(command_err("storage path is empty"));
    }
    std::fs::create_dir_all(&new_dir).map_err(map_err)?;

    let mut state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let old_dir = state.db.data_dir().clone();
    if old_dir == new_dir {
        write_data_dir_override(&new_dir).map_err(map_err)?;
        return Ok(format!("Using {}", new_dir.to_string_lossy()));
    }

    let transcripts = state.db.list_transcripts(true).map_err(map_err)?;
    if transcripts.is_empty() {
        relocate_empty_storage(&old_dir, &new_dir).map_err(map_err)?;
    } else if old_dir != new_dir {
        return Err(command_err(
            "Cannot move storage while meetings exist. Export or delete transcripts first, or pick this folder before recording.",
        ));
    }

    write_data_dir_override(&new_dir).map_err(map_err)?;
    state.db = Database::open(new_dir.clone()).map_err(map_err)?;
    Ok(format!(
        "Transcripts and summaries will be stored in {}",
        new_dir.to_string_lossy()
    ))
}

fn relocate_empty_storage(old_dir: &PathBuf, new_dir: &PathBuf) -> Result<(), String> {
    if old_dir == new_dir {
        return Ok(());
    }
    use crate::legacy_paths::LEGACY_DB_FILENAME;
    for name in ["notestack.db", LEGACY_DB_FILENAME] {
        let from = old_dir.join(name);
        let to = new_dir.join(name);
        if from.is_file() && !to.exists() {
            if let Err(e) = std::fs::rename(&from, &to) {
                std::fs::copy(&from, &to).map_err(|e2| format!("copy db: {} / {}", e, e2))?;
                let _ = std::fs::remove_file(&from);
            }
        }
    }
    let old_recordings = old_dir.join("recordings");
    let new_recordings = new_dir.join("recordings");
    if old_recordings.is_dir() {
        std::fs::create_dir_all(&new_recordings).map_err(|e| e.to_string())?;
        for entry in std::fs::read_dir(&old_recordings).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let dest = new_recordings.join(entry.file_name());
            if dest.exists() {
                continue;
            }
            if let Err(e) = std::fs::rename(entry.path(), &dest) {
                std::fs::copy(entry.path(), &dest)
                    .map_err(|e2| format!("copy recording: {} / {}", e, e2))?;
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn get_hardware_hints() -> Result<crate::system::HardwareHints, CommandError> {
    run_blocking(|| Ok(crate::system::hardware_hints())).await
}

// ---------- Folders ----------

#[tauri::command]
pub fn list_folders(state: State<Mutex<AppState>>) -> Result<Vec<Folder>, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state.db.list_folders().map_err(map_err)
}

#[derive(Debug, Deserialize)]
pub struct CreateFolderArgs {
    pub name: String,
    pub color: Option<String>,
}

#[tauri::command]
pub fn create_folder(
    args: CreateFolderArgs,
    state: State<Mutex<AppState>>,
) -> Result<Folder, CommandError> {
    let name = args.name.trim();
    if name.is_empty() {
        return Err(command_err("Folder name cannot be empty"));
    }
    let folder = Folder {
        id: Uuid::new_v4().to_string(),
        name: name.to_string(),
        color: args
            .color
            .filter(|c| !c.trim().is_empty())
            .unwrap_or_else(|| "#0f5c4e".to_string()),
        created_at: now_iso(),
    };
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state.db.insert_folder(&folder).map_err(map_err)?;
    Ok(folder)
}

#[derive(Debug, Deserialize)]
pub struct UpdateFolderArgs {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[tauri::command]
pub fn update_folder(
    args: UpdateFolderArgs,
    state: State<Mutex<AppState>>,
) -> Result<Folder, CommandError> {
    let name = args.name.trim();
    if name.is_empty() {
        return Err(command_err("Folder name cannot be empty"));
    }
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state
        .db
        .update_folder(&args.id, name, args.color.trim())
        .map_err(map_err)?
        .ok_or_else(|| command_err("folder not found"))
}

#[tauri::command]
pub fn delete_folder(id: String, state: State<Mutex<AppState>>) -> Result<(), CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state.db.delete_folder(&id).map_err(map_err)?;
    Ok(())
}

// ---------- Transcripts ----------

#[tauri::command]
pub fn list_transcripts(
    include_deleted: Option<bool>,
    state: State<Mutex<AppState>>,
) -> Result<Vec<Transcript>, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state
        .db
        .list_transcripts(include_deleted.unwrap_or(false))
        .map_err(map_err)
}

#[tauri::command]
pub fn search_transcripts(
    query: String,
    state: State<Mutex<AppState>>,
) -> Result<Vec<Transcript>, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state.db.search_transcripts(&query).map_err(map_err)
}

#[tauri::command]
pub fn get_transcript(id: String, state: State<Mutex<AppState>>) -> Result<Transcript, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state
        .db
        .get_transcript(&id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))
}

#[derive(Debug, Deserialize)]
pub struct CreateTranscriptArgs {
    pub title: Option<String>,
    pub transcript_text: Option<String>,
    pub manual_notes: Option<String>,
    pub template_id: Option<String>,
    pub folder_id: Option<String>,
    pub attendees: Option<String>,
}

#[tauri::command]
pub fn create_transcript(
    args: CreateTranscriptArgs,
    state: State<Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let now = now_iso();
    let settings = AppSettings::load(&state.db);
    let t = Transcript {
        id: Uuid::new_v4().to_string(),
        title: args
            .title
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("Meeting {}", chrono_prefix())),
        created_at: now.clone(),
        updated_at: now,
        transcript_text: args.transcript_text.unwrap_or_default(),
        notes_text: String::new(),
        manual_notes: args.manual_notes.unwrap_or_default(),
        ai_additions: String::new(),
        instant_summary: String::new(),
        tasks_json: "[]".to_string(),
        template_id: args
            .template_id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| settings.default_template_id.clone()),
        folder_id: args.folder_id.filter(|s| !s.trim().is_empty()),
        attendees: args.attendees.unwrap_or_default(),
        audio_path: None,
        duration_ms: None,
        deleted_at: None,
    };
    state.db.insert_transcript(&t).map_err(map_err)?;
    Ok(t)
}

fn chrono_prefix() -> String {
    chrono::Local::now().format("%b %d, %H:%M").to_string()
}

#[derive(Debug, Deserialize)]
pub struct UpdateTranscriptArgs {
    pub id: String,
    pub title: Option<String>,
    pub transcript_text: Option<String>,
    pub notes_text: Option<String>,
    pub manual_notes: Option<String>,
    pub ai_additions: Option<String>,
    pub instant_summary: Option<String>,
    pub tasks_json: Option<String>,
    pub template_id: Option<String>,
    pub folder_id: Option<String>,
    pub clear_folder: Option<bool>,
    pub attendees: Option<String>,
    pub duration_ms: Option<i64>,
}

#[tauri::command]
pub fn update_transcript(
    args: UpdateTranscriptArgs,
    state: State<Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = state
        .db
        .get_transcript(&args.id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    if let Some(title) = args.title {
        t.title = title;
    }
    if let Some(text) = args.transcript_text {
        t.transcript_text = text;
    }
    if let Some(notes) = args.notes_text {
        t.notes_text = notes;
    }
    if let Some(v) = args.manual_notes {
        t.manual_notes = v;
    }
    if let Some(v) = args.ai_additions {
        t.ai_additions = v;
    }
    if let Some(v) = args.instant_summary {
        t.instant_summary = v;
    }
    if let Some(v) = args.tasks_json {
        t.tasks_json = v;
    }
    if let Some(v) = args.template_id {
        t.template_id = v;
    }
    if args.clear_folder.unwrap_or(false) {
        t.folder_id = None;
    } else if let Some(v) = args.folder_id {
        t.folder_id = if v.trim().is_empty() { None } else { Some(v) };
    }
    if let Some(v) = args.attendees {
        t.attendees = v;
    }
    if let Some(d) = args.duration_ms {
        t.duration_ms = Some(d);
    }
    t.updated_at = now_iso();
    state.db.update_transcript(&t).map_err(map_err)?;
    Ok(t)
}

#[tauri::command]
pub fn delete_transcript(id: String, state: State<Mutex<AppState>>) -> Result<(), CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state.db.soft_delete_transcript(&id).map_err(map_err)?;
    Ok(())
}

#[tauri::command]
pub fn restore_transcript(id: String, state: State<Mutex<AppState>>) -> Result<(), CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    state.db.restore_transcript(&id).map_err(map_err)?;
    Ok(())
}

#[tauri::command]
pub fn purge_transcript(id: String, state: State<Mutex<AppState>>) -> Result<(), CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    if let Some(t) = state.db.get_transcript(&id).map_err(map_err)? {
        if let Some(path) = t.audio_path {
            let _ = std::fs::remove_file(path);
        }
    }
    state.db.purge_transcript(&id).map_err(map_err)?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct SaveAudioArgs {
    pub transcript_id: String,
    pub audio_base64: String,
    pub extension: Option<String>,
}

#[tauri::command]
pub fn save_recording_audio(
    args: SaveAudioArgs,
    state: State<Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = state
        .db
        .get_transcript(&args.transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(args.audio_base64.trim())
        .map_err(|e| CommandError::from(format!("invalid audio data: {}", e)))?;

    let ext = args
        .extension
        .filter(|e| !e.is_empty())
        .unwrap_or_else(|| "wav".into());
    let filename = format!("{}.{}", t.id, ext);
    let path = state.db.recordings_dir().join(&filename);
    std::fs::write(&path, &bytes).map_err(map_err)?;

    t.audio_path = Some(path.to_string_lossy().to_string());
    t.updated_at = now_iso();
    state.db.update_transcript(&t).map_err(map_err)?;
    Ok(t)
}

// ---------- Ollama (all async / non-blocking) ----------

#[derive(Debug, Serialize)]
pub struct OllamaStatus {
    pub connected: bool,
    pub message: String,
}

#[tauri::command]
pub async fn ollama_is_installed() -> Result<OllamaInstallStatus, CommandError> {
    run_blocking(|| {
        let installed = is_ollama_installed();
        Ok(OllamaInstallStatus {
            installed,
            message: if installed {
                "Ollama is installed.".into()
            } else {
                "Ollama was not found. Install it automatically or from ollama.com/download.".into()
            },
        })
    })
    .await
}

#[tauri::command]
pub async fn ollama_install() -> Result<String, CommandError> {
    run_blocking(|| install_ollama().map_err(map_err)).await
}

#[tauri::command]
pub async fn ollama_start() -> Result<String, CommandError> {
    run_blocking(|| start_ollama().map_err(map_err)).await
}

#[tauri::command]
pub async fn ollama_check_connection(base_url: Option<String>) -> Result<OllamaStatus, CommandError> {
    run_blocking(move || {
        let client = OllamaClient::new(base_url);
        match client.check_connection() {
            Ok(()) => Ok(OllamaStatus {
                connected: true,
                message: "Connected to Ollama".into(),
            }),
            Err(e) => Ok(OllamaStatus {
                connected: false,
                message: e.to_string(),
            }),
        }
    })
    .await
}

#[tauri::command]
pub async fn ollama_list_models(
    base_url: Option<String>,
) -> Result<Vec<crate::ollama::OllamaModel>, CommandError> {
    run_blocking(move || {
        let client = OllamaClient::new(base_url);
        client.list_models().map_err(map_err)
    })
    .await
}

#[tauri::command]
pub async fn ollama_pull_model(
    app: tauri::AppHandle,
    model: String,
    base_url: Option<String>,
) -> Result<String, CommandError> {
    use tauri::Emitter;

    run_blocking(move || {
        let client = OllamaClient::new(base_url);
        client
            .pull_model(&model, |progress| {
                let _ = app.emit("ollama-pull-progress", progress);
            })
            .map_err(map_err)
    })
    .await
}

#[tauri::command]
pub async fn ollama_test_model(
    model: String,
    base_url: Option<String>,
) -> Result<String, CommandError> {
    run_blocking(move || {
        let client = OllamaClient::new(base_url);
        client.test_model(&model).map_err(map_err)
    })
    .await
}

// ---------- AI Notes, Recipes & Chat (never hold Mutex across HTTP) ----------

fn resolve_template_sections(settings: &AppSettings, template_id: &str) -> (String, Option<String>) {
    if let Ok(custom) = serde_json::from_str::<Vec<serde_json::Value>>(&settings.custom_templates_json) {
        for item in custom {
            if item.get("id").and_then(|v| v.as_str()) == Some(template_id) {
                let label = item
                    .get("label")
                    .and_then(|v| v.as_str())
                    .unwrap_or(template_id)
                    .to_string();
                let sections = item
                    .get("sections")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                return (label, sections);
            }
        }
    }

    let built_in = match template_id {
        "one_on_one" => (
            "1:1 check-in",
            Some("## Wins & Updates\n## Blockers & Feedback\n## Career / Growth\n## Action Items"),
        ),
        "customer_call" => (
            "Customer call",
            Some("## Context & Goals\n## Key Feedback & Pain Points\n## Commitments & Risks\n## Next Steps"),
        ),
        "sales_call" => (
            "Sales call",
            Some("## Prospect Goals & Use Case\n## Stakeholders & Timeline\n## Objections & Questions\n## Next Steps"),
        ),
        "standup" => (
            "Standup",
            Some("## Completed\n## Today's Focus\n## Blockers"),
        ),
        "investor_pitch" => (
            "Investor pitch",
            Some("## Pitch Highlights\n## Investor Questions & Concerns\n## Diligence Requests\n## Follow-ups"),
        ),
        "user_research" => (
            "User research",
            Some("## Participant Context\n## Key Observations & Quotes\n## Friction Points\n## Product Takeaways"),
        ),
        "interview" => (
            "Candidate interview",
            Some("## Background & Strengths\n## Deep-Dive Notes\n## Concerns & Open Questions\n## Recommendation"),
        ),
        "weekly_sync" => (
            "Weekly product sync",
            Some("## Decisions\n## Key Updates\n## Open Questions\n## Action Items"),
        ),
        _ => (
            "General meeting",
            Some("## Summary\n## Key Decisions\n## Discussion Highlights\n## Action Items"),
        ),
    };
    (built_in.0.to_string(), built_in.1.map(|s| s.to_string()))
}

#[tauri::command]
pub async fn generate_notes_from_transcript(
    transcript_id: String,
    model: Option<String>,
    state: State<'_, Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let (base_url, chosen_model, transcript_text) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let t = guard
            .db
            .get_transcript(&transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        if t.transcript_text.trim().is_empty() {
            return Err(command_err("Add transcript text before generating notes"));
        }
        (settings.ollama_base_url, chosen, t.transcript_text)
    };

    let notes = run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .generate_notes(&chosen_model, &transcript_text)
            .map_err(map_err)
    })
    .await?;

    let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = guard
        .db
        .get_transcript(&transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    t.notes_text = notes;
    t.updated_at = now_iso();
    guard.db.update_transcript(&t).map_err(map_err)?;
    Ok(t)
}

fn meeting_context_block(transcripts: &[Transcript]) -> String {
    transcripts
        .iter()
        .take(14)
        .map(|t| {
            format!(
                "### {} ({})\nAttendees: {}\nSummary: {}\nNotes: {}\nTranscript excerpt: {}\n",
                t.title,
                t.created_at,
                if t.attendees.trim().is_empty() { "—" } else { &t.attendees },
                t.instant_summary,
                if !t.ai_additions.trim().is_empty() {
                    &t.ai_additions
                } else if !t.notes_text.trim().is_empty() {
                    &t.notes_text
                } else {
                    &t.manual_notes
                },
                t.transcript_text.chars().take(1200).collect::<String>()
            )
        })
        .collect::<Vec<_>>()
        .join("\n")
}

#[tauri::command]
pub async fn enhance_notes_for_transcript(
    transcript_id: String,
    model: Option<String>,
    state: State<'_, Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let (base_url, chosen_model, transcript_text, manual_notes, template_label, template_sections) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = model
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| settings.default_model.clone());
        let t = guard
            .db
            .get_transcript(&transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        if t.transcript_text.trim().is_empty() && t.manual_notes.trim().is_empty() {
            return Err(command_err("Add a transcript or manual notes before enhancing"));
        }
        let (label, sections) = resolve_template_sections(&settings, &t.template_id);
        (
            settings.ollama_base_url,
            chosen,
            t.transcript_text,
            t.manual_notes,
            label,
            sections,
        )
    };

    let manual_clone = manual_notes.clone();
    let (ai, tasks_json) = run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        let ai = client
            .enhance_notes(
                &chosen_model,
                &transcript_text,
                &manual_clone,
                &template_label,
                template_sections.as_deref(),
            )
            .map_err(map_err)?;
        let combined = format!("{}\n\n{}", manual_clone.trim(), ai.trim());
        let tasks = client
            .extract_tasks_json(&chosen_model, &combined)
            .unwrap_or_else(|_| "[]".to_string());
        Ok((ai, tasks))
    })
    .await?;

    let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = guard
        .db
        .get_transcript(&transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    t.ai_additions = ai;
    t.notes_text = if t.manual_notes.trim().is_empty() {
        t.ai_additions.trim().to_string()
    } else {
        format!(
            "{}\n\n---\n\n{}",
            t.manual_notes.trim(),
            t.ai_additions.trim()
        )
    };
    if tasks_json != "[]" || t.tasks_json.trim().is_empty() {
        t.tasks_json = tasks_json;
    }
    t.updated_at = now_iso();
    guard.db.update_transcript(&t).map_err(map_err)?;
    Ok(t)
}

#[tauri::command]
pub async fn generate_instant_summary(
    transcript_id: String,
    model: Option<String>,
    state: State<'_, Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let (base_url, chosen_model, source_text) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let t = guard
            .db
            .get_transcript(&transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        let source = if !t.transcript_text.trim().is_empty() {
            t.transcript_text
        } else if !t.manual_notes.trim().is_empty() {
            t.manual_notes
        } else {
            return Err(command_err("Add transcript text or notes first"));
        };
        (settings.ollama_base_url, chosen, source)
    };

    let summary = run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .instant_summary(&chosen_model, &source_text)
            .map_err(map_err)
    })
    .await?;

    let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = guard
        .db
        .get_transcript(&transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    t.instant_summary = summary;
    t.updated_at = now_iso();
    guard.db.update_transcript(&t).map_err(map_err)?;
    Ok(t)
}

#[derive(Debug, Deserialize)]
pub struct RunRecipeArgs {
    pub transcript_id: String,
    pub recipe_prompt: String,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn run_meeting_recipe(
    args: RunRecipeArgs,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model, title, attendees, notes, transcript) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = args
            .model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let t = guard
            .db
            .get_transcript(&args.transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        let combined_notes = format!(
            "{}\n\n{}",
            t.manual_notes.trim(),
            if !t.ai_additions.trim().is_empty() {
                t.ai_additions.trim()
            } else {
                t.notes_text.trim()
            }
        );
        (
            settings.ollama_base_url,
            chosen,
            t.title,
            t.attendees,
            combined_notes,
            t.transcript_text,
        )
    };

    let recipe_prompt = args.recipe_prompt;
    run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .run_recipe(
                &chosen_model,
                &recipe_prompt,
                &title,
                &attendees,
                &notes,
                &transcript,
            )
            .map_err(map_err)
    })
    .await
}

#[derive(Debug, Deserialize)]
pub struct ChatMessageInput {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct AskMeetingChatArgs {
    pub transcript_id: String,
    pub question: String,
    pub history: Option<Vec<ChatMessageInput>>,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn ask_meeting_chat(
    args: AskMeetingChatArgs,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model, context) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = args
            .model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let t = guard
            .db
            .get_transcript(&args.transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        let ctx = format!(
            "Title: {}\nDate: {}\nAttendees: {}\n\nSummary:\n{}\n\nUser Notes:\n{}\n\nEnhanced Notes:\n{}\n\nTranscript:\n{}",
            t.title,
            t.created_at,
            t.attendees,
            t.instant_summary,
            t.manual_notes,
            t.ai_additions,
            t.transcript_text.chars().take(12_000).collect::<String>(),
        );
        (settings.ollama_base_url, chosen, ctx)
    };

    let history: Vec<(String, String)> = args
        .history
        .unwrap_or_default()
        .into_iter()
        .map(|m| (m.role, m.content))
        .collect();
    let question = args.question;

    run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .chat_with_context(&chosen_model, "meeting note", &context, &history, &question)
            .map_err(map_err)
    })
    .await
}

#[derive(Debug, Deserialize)]
pub struct AskMeetingsChatArgs {
    pub question: String,
    pub folder_id: Option<String>,
    pub history: Option<Vec<ChatMessageInput>>,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn ask_meetings_chat(
    args: AskMeetingsChatArgs,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model, context, scope_label) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = args
            .model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let mut list = guard.db.list_transcripts(false).map_err(map_err)?;
        let mut scope = "meeting history".to_string();
        if let Some(ref fid) = args.folder_id {
            if !fid.trim().is_empty() {
                list.retain(|t| t.folder_id.as_deref() == Some(fid.as_str()));
                if let Ok(folders) = guard.db.list_folders() {
                    if let Some(f) = folders.into_iter().find(|f| f.id == *fid) {
                        scope = format!("folder \"{}\"", f.name);
                    }
                }
            }
        }
        let ctx = meeting_context_block(&list);
        (settings.ollama_base_url, chosen, ctx, scope)
    };

    let history: Vec<(String, String)> = args
        .history
        .unwrap_or_default()
        .into_iter()
        .map(|m| (m.role, m.content))
        .collect();
    let question = args.question;

    run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .chat_with_context(&chosen_model, &scope_label, &context, &history, &question)
            .map_err(map_err)
    })
    .await
}

#[derive(Debug, Deserialize)]
pub struct AskMeetingsArgs {
    pub question: String,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn ask_across_meetings(
    args: AskMeetingsArgs,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    ask_meetings_chat(
        AskMeetingsChatArgs {
            question: args.question,
            folder_id: None,
            history: None,
            model: args.model,
        },
        state,
    )
    .await
}

#[tauri::command]
pub async fn generate_daily_digest(
    model: Option<String>,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model, context) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let list = guard.db.list_transcripts(false).map_err(map_err)?;
        let recent: Vec<_> = list.into_iter().take(20).collect();
        (settings.ollama_base_url, chosen, meeting_context_block(&recent))
    };

    run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client.daily_digest(&chosen_model, &context).map_err(map_err)
    })
    .await
}

#[derive(Debug, Deserialize)]
pub struct MeetingPrepArgs {
    pub event_title: String,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn generate_meeting_prep(
    args: MeetingPrepArgs,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model, context) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = args
            .model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        let list = guard.db.list_transcripts(false).map_err(map_err)?;
        (settings.ollama_base_url, chosen, meeting_context_block(&list))
    };

    let event_title = args.event_title;
    run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .meeting_prep(&chosen_model, &event_title, &context)
            .map_err(map_err)
    })
    .await
}

#[derive(Debug, Deserialize)]
pub struct LiveSkillArgs {
    pub skill: String,
    pub transcript_so_far: String,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn run_live_skill(
    args: LiveSkillArgs,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = args
            .model
            .filter(|m| !m.is_empty())
            .unwrap_or(settings.default_model);
        (settings.ollama_base_url, chosen)
    };

    let skill = args.skill;
    let transcript = args.transcript_so_far;
    run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        client
            .live_skill(&chosen_model, &skill, &transcript)
            .map_err(map_err)
    })
    .await
}

#[derive(Debug, Deserialize)]
pub struct TranscribeAudioBase64Args {
    pub audio_base64: String,
    pub model: Option<String>,
}

#[tauri::command]
pub async fn transcribe_audio_base64(
    args: TranscribeAudioBase64Args,
    state: State<'_, Mutex<AppState>>,
) -> Result<String, CommandError> {
    let (base_url, chosen_model) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = args
            .model
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| {
                if settings.transcription_model.trim().is_empty() {
                    crate::ollama::DEFAULT_TRANSCRIPTION_MODEL.to_string()
                } else {
                    settings.transcription_model.clone()
                }
            });
        (settings.ollama_base_url, chosen)
    };

    let audio_b64 = args.audio_base64;
    run_blocking(move || {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(audio_b64.trim())
            .map_err(|e| CommandError::from(format!("invalid audio data: {}", e)))?;
        let client = OllamaClient::new(Some(base_url));
        client
            .transcribe_audio_bytes(&chosen_model, &bytes, "chunk.wav")
            .map_err(map_err)
    })
    .await
}

#[tauri::command]
pub async fn transcribe_recording_audio(
    transcript_id: String,
    model: Option<String>,
    state: State<'_, Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let (base_url, chosen_model, audio_path, identify_speakers, label_model) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let chosen = model
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| {
                if settings.transcription_model.trim().is_empty() {
                    crate::ollama::DEFAULT_TRANSCRIPTION_MODEL.to_string()
                } else {
                    settings.transcription_model.clone()
                }
            });
        let t = guard
            .db
            .get_transcript(&transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        let path = t
            .audio_path
            .clone()
            .ok_or_else(|| command_err("no audio saved for this recording"))?;
        let lbl = if settings.default_model.trim().is_empty() {
            "llama3.2".to_string()
        } else {
            settings.default_model.clone()
        };
        (
            settings.ollama_base_url,
            chosen,
            path,
            settings.identify_speakers,
            lbl,
        )
    };

    let text = run_blocking(move || {
        let client = OllamaClient::new(Some(base_url));
        let mut text = client
            .transcribe_audio_file(&chosen_model, std::path::Path::new(&audio_path))
            .map_err(map_err)?;
        if identify_speakers && !text.trim().is_empty() {
            if let Ok(labeled) = client.label_speakers(&label_model, &text) {
                if !labeled.trim().is_empty() {
                    text = labeled;
                }
            }
        }
        Ok(text)
    })
    .await?;

    let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = guard
        .db
        .get_transcript(&transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    if !text.trim().is_empty() {
        let existing = t.transcript_text.trim();
        if existing.is_empty() || !existing.to_lowercase().contains("speaker 1:") {
            t.transcript_text = text;
        } else {
            t.transcript_text = format!("{}\n{}", existing, text.trim());
        }
    }
    t.updated_at = now_iso();
    guard.db.update_transcript(&t).map_err(map_err)?;
    Ok(t)
}

#[tauri::command]
pub fn strip_audio_after_transcribe(
    transcript_id: String,
    state: State<Mutex<AppState>>,
) -> Result<Transcript, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let mut t = state
        .db
        .get_transcript(&transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    if let Some(path) = t.audio_path.clone() {
        let _ = std::fs::remove_file(path);
        t.audio_path = None;
        t.updated_at = now_iso();
        state.db.update_transcript(&t).map_err(map_err)?;
    }
    Ok(t)
}

// ---------- Google Calendar & System ----------

#[tauri::command]
pub fn google_calendar_status(
    state: State<Mutex<AppState>>,
) -> Result<GoogleCalendarStatus, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let settings = AppSettings::load(&state.db);
    google_calendar::status(&state.db, &settings.google_oauth_client_id).map_err(map_err)
}

#[tauri::command]
pub async fn google_calendar_connect(
    app: tauri::AppHandle,
    state: State<'_, Mutex<AppState>>,
) -> Result<GoogleCalendarStatus, CommandError> {
    let client_id = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        AppSettings::load(&guard.db).google_oauth_client_id
    };
    let client_id_for_oauth = client_id.clone();
    let token_res = run_blocking(move || {
        google_calendar::run_oauth_flow(&client_id_for_oauth, &|url| {
            app.opener()
                .open_url(url, None::<&str>)
                .map_err(|e| e.to_string())
        })
        .map_err(map_err)
    })
    .await?;

    let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
    google_calendar::finalize_connection(&guard.db, &client_id, &token_res).map_err(map_err)
}

#[tauri::command]
pub fn google_calendar_disconnect(
    state: State<Mutex<AppState>>,
) -> Result<GoogleCalendarStatus, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let settings = AppSettings::load(&state.db);
    google_calendar::disconnect(&state.db).map_err(map_err)?;
    google_calendar::status(&state.db, &settings.google_oauth_client_id).map_err(map_err)
}

#[tauri::command]
pub async fn google_calendar_sync(
    state: State<'_, Mutex<AppState>>,
) -> Result<AppSettings, CommandError> {
    let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
    let settings = AppSettings::load(&guard.db);
    let events = google_calendar::sync_events(&guard.db, &settings.google_oauth_client_id)
        .map_err(map_err)?;
    let merged = google_calendar::merge_google_events(&settings.calendar_events_json, &events)
        .map_err(map_err)?;
    let mut next = settings;
    next.calendar_events_json = merged;
    next.save(&guard.db).map_err(map_err)?;
    Ok(next)
}

#[tauri::command]
pub async fn detect_foreground_meeting() -> Result<Option<ForegroundMeeting>, CommandError> {
    run_blocking(|| Ok(crate::system::detect_foreground_meeting())).await
}

// ---------- Connectors & Export (async) ----------

#[tauri::command]
pub async fn share_meeting_note(
    transcript_id: String,
    channel: String,
    state: State<'_, Mutex<AppState>>,
) -> Result<(), CommandError> {
    let (settings, t, ch) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let t = guard
            .db
            .get_transcript(&transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        let ch = match channel.to_lowercase().as_str() {
            "slack" => ShareChannel::Slack,
            "notion" => ShareChannel::Notion,
            "zapier" => ShareChannel::Zapier,
            _ => return Err(command_err("Unknown share channel")),
        };
        (settings, t, ch)
    };
    run_blocking(move || integrations::share_channel(&settings, ch, &t).map_err(map_err)).await
}

#[tauri::command]
pub async fn auto_share_meeting_note(
    transcript_id: String,
    state: State<'_, Mutex<AppState>>,
) -> Result<Vec<ShareResult>, CommandError> {
    let (settings, t) = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        let settings = AppSettings::load(&guard.db);
        let t = guard
            .db
            .get_transcript(&transcript_id)
            .map_err(map_err)?
            .ok_or_else(|| command_err("transcript not found"))?;
        (settings, t)
    };
    run_blocking(move || Ok(auto_share_after_enhance(&settings, &t))).await
}

#[tauri::command]
pub async fn test_integration_connector(
    channel: String,
    state: State<'_, Mutex<AppState>>,
) -> Result<(), CommandError> {
    let settings = {
        let guard = state.lock().map_err(|_| command_err("state lock failed"))?;
        AppSettings::load(&guard.db)
    };
    run_blocking(move || match channel.to_lowercase().as_str() {
        "slack" => test_slack(&settings.slack_webhook_url).map_err(map_err),
        "zapier" => test_zapier(&settings.zapier_webhook_url).map_err(map_err),
        "notion" => {
            if settings.notion_integration_token.trim().is_empty()
                || settings.notion_database_id.trim().is_empty()
            {
                return Err(command_err("Notion token and database ID are required"));
            }
            Ok(())
        }
        _ => Err(command_err("Unknown connector")),
    })
    .await
}

#[tauri::command]
pub fn build_meeting_export_markdown(
    transcript_id: String,
    state: State<Mutex<AppState>>,
) -> Result<String, CommandError> {
    let state = state.lock().map_err(|_| command_err("state lock failed"))?;
    let t = state
        .db
        .get_transcript(&transcript_id)
        .map_err(map_err)?
        .ok_or_else(|| command_err("transcript not found"))?;
    Ok(integrations::meeting_markdown(&t))
}

#[tauri::command]
pub fn save_markdown_file(path: String, content: String) -> Result<(), CommandError> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(command_err("Export path is empty"));
    }
    std::fs::write(trimmed, content).map_err(map_err)?;
    Ok(())
}
