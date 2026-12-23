mod commands;
mod db;
mod google_calendar;
mod integrations;
mod legacy_paths;
mod ollama;
mod state;
mod system;

use state::{app_data_dir, AppState};
use std::sync::Mutex;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let data_dir = app_data_dir();
    let database = db::Database::open(data_dir).expect("failed to open database");

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Mutex::new(AppState { db: database }))
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::save_settings,
            commands::get_data_dir,
            commands::get_hardware_hints,
            commands::set_storage_directory,
            commands::list_folders,
            commands::create_folder,
            commands::update_folder,
            commands::delete_folder,
            commands::list_transcripts,
            commands::search_transcripts,
            commands::get_transcript,
            commands::create_transcript,
            commands::update_transcript,
            commands::delete_transcript,
            commands::restore_transcript,
            commands::purge_transcript,
            commands::save_recording_audio,
            commands::enhance_notes_for_transcript,
            commands::generate_instant_summary,
            commands::run_meeting_recipe,
            commands::ask_meeting_chat,
            commands::ask_meetings_chat,
            commands::ask_across_meetings,
            commands::generate_daily_digest,
            commands::generate_meeting_prep,
            commands::run_live_skill,
            commands::strip_audio_after_transcribe,
            commands::transcribe_recording_audio,
            commands::transcribe_audio_base64,
            commands::ollama_is_installed,
            commands::ollama_install,
            commands::ollama_start,
            commands::ollama_check_connection,
            commands::ollama_list_models,
            commands::ollama_pull_model,
            commands::ollama_test_model,
            commands::generate_notes_from_transcript,
            commands::google_calendar_status,
            commands::google_calendar_connect,
            commands::google_calendar_disconnect,
            commands::google_calendar_sync,
            commands::detect_foreground_meeting,
            commands::share_meeting_note,
            commands::auto_share_meeting_note,
            commands::test_integration_connector,
            commands::build_meeting_export_markdown,
            commands::save_markdown_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
