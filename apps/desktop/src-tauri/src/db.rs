use crate::legacy_paths::LEGACY_DB_FILENAME;
use chrono::{DateTime, Utc};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum DbError {
    #[error("{0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("{0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Folder {
    pub id: String,
    pub name: String,
    pub color: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Transcript {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    pub transcript_text: String,
    pub notes_text: String,
    pub manual_notes: String,
    pub ai_additions: String,
    pub instant_summary: String,
    pub tasks_json: String,
    pub template_id: String,
    pub folder_id: Option<String>,
    pub attendees: String,
    pub audio_path: Option<String>,
    pub duration_ms: Option<i64>,
    pub deleted_at: Option<String>,
}

pub struct Database {
    conn: Mutex<Connection>,
    data_dir: PathBuf,
}

impl Database {
    pub fn open(data_dir: PathBuf) -> Result<Self, DbError> {
        std::fs::create_dir_all(&data_dir)?;
        std::fs::create_dir_all(data_dir.join("recordings"))?;
        let db_path = data_dir.join("notestack.db");
        if !db_path.exists() {
            let legacy_db = data_dir.join(LEGACY_DB_FILENAME);
            if legacy_db.is_file() {
                let _ = std::fs::rename(&legacy_db, &db_path);
            }
        }
        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS transcripts (
                id TEXT PRIMARY KEY NOT NULL,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                transcript_text TEXT NOT NULL DEFAULT '',
                notes_text TEXT NOT NULL DEFAULT '',
                audio_path TEXT,
                duration_ms INTEGER
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY NOT NULL,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS folders (
                id TEXT PRIMARY KEY NOT NULL,
                name TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT '#0f5c4e',
                created_at TEXT NOT NULL
            );
            ",
        )?;
        migrate_transcripts_schema(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
            data_dir,
        })
    }

    pub fn data_dir(&self) -> &PathBuf {
        &self.data_dir
    }

    pub fn recordings_dir(&self) -> PathBuf {
        self.data_dir.join("recordings")
    }

    pub fn list_folders(&self) -> Result<Vec<Folder>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, color, created_at FROM folders ORDER BY name COLLATE NOCASE ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(Folder {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
                created_at: row.get(3)?,
            })
        })?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn insert_folder(&self, folder: &Folder) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO folders (id, name, color, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![folder.id, folder.name, folder.color, folder.created_at],
        )?;
        Ok(())
    }

    pub fn update_folder(&self, id: &str, name: &str, color: &str) -> Result<Option<Folder>, DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE folders SET name = ?2, color = ?3 WHERE id = ?1",
            params![id, name, color],
        )?;
        let mut stmt = conn.prepare("SELECT id, name, color, created_at FROM folders WHERE id = ?1")?;
        let mut rows = stmt.query(params![id])?;
        if let Some(row) = rows.next()? {
            return Ok(Some(Folder {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
                created_at: row.get(3)?,
            }));
        }
        Ok(None)
    }

    pub fn delete_folder(&self, id: &str) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE transcripts SET folder_id = NULL WHERE folder_id = ?1",
            params![id],
        )?;
        conn.execute("DELETE FROM folders WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn list_transcripts(&self, include_deleted: bool) -> Result<Vec<Transcript>, DbError> {
        let conn = self.conn.lock().unwrap();
        let sql = if include_deleted {
            "SELECT id, title, created_at, updated_at, transcript_text, notes_text, manual_notes,
                    ai_additions, instant_summary, tasks_json, template_id, folder_id, attendees,
                    audio_path, duration_ms, deleted_at
             FROM transcripts ORDER BY created_at DESC"
        } else {
            "SELECT id, title, created_at, updated_at, transcript_text, notes_text, manual_notes,
                    ai_additions, instant_summary, tasks_json, template_id, folder_id, attendees,
                    audio_path, duration_ms, deleted_at
             FROM transcripts WHERE deleted_at IS NULL ORDER BY created_at DESC"
        };
        let mut stmt = conn.prepare(sql)?;
        let rows = stmt.query_map([], row_to_transcript)?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_transcript(&self, id: &str) -> Result<Option<Transcript>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, title, created_at, updated_at, transcript_text, notes_text, manual_notes,
                    ai_additions, instant_summary, tasks_json, template_id, folder_id, attendees,
                    audio_path, duration_ms, deleted_at
             FROM transcripts WHERE id = ?1",
        )?;
        let mut rows = stmt.query(params![id])?;
        if let Some(row) = rows.next()? {
            return Ok(Some(row_to_transcript(row)?));
        }
        Ok(None)
    }

    pub fn insert_transcript(&self, transcript: &Transcript) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO transcripts (id, title, created_at, updated_at, transcript_text, notes_text,
             manual_notes, ai_additions, instant_summary, tasks_json, template_id, folder_id, attendees,
             audio_path, duration_ms, deleted_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            params![
                transcript.id,
                transcript.title,
                transcript.created_at,
                transcript.updated_at,
                transcript.transcript_text,
                transcript.notes_text,
                transcript.manual_notes,
                transcript.ai_additions,
                transcript.instant_summary,
                transcript.tasks_json,
                transcript.template_id,
                transcript.folder_id,
                transcript.attendees,
                transcript.audio_path,
                transcript.duration_ms,
                transcript.deleted_at,
            ],
        )?;
        Ok(())
    }

    pub fn update_transcript(&self, transcript: &Transcript) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE transcripts SET title = ?2, updated_at = ?3, transcript_text = ?4, notes_text = ?5,
             manual_notes = ?6, ai_additions = ?7, instant_summary = ?8, tasks_json = ?9, template_id = ?10,
             folder_id = ?11, attendees = ?12, audio_path = ?13, duration_ms = ?14, deleted_at = ?15 WHERE id = ?1",
            params![
                transcript.id,
                transcript.title,
                transcript.updated_at,
                transcript.transcript_text,
                transcript.notes_text,
                transcript.manual_notes,
                transcript.ai_additions,
                transcript.instant_summary,
                transcript.tasks_json,
                transcript.template_id,
                transcript.folder_id,
                transcript.attendees,
                transcript.audio_path,
                transcript.duration_ms,
                transcript.deleted_at,
            ],
        )?;
        Ok(())
    }

    pub fn soft_delete_transcript(&self, id: &str) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE transcripts SET deleted_at = ?2, updated_at = ?2 WHERE id = ?1",
            params![id, now_iso()],
        )?;
        Ok(())
    }

    pub fn restore_transcript(&self, id: &str) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "UPDATE transcripts SET deleted_at = NULL, updated_at = ?2 WHERE id = ?1",
            params![id, now_iso()],
        )?;
        Ok(())
    }

    pub fn purge_transcript(&self, id: &str) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute("DELETE FROM transcripts WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn search_transcripts(&self, query: &str) -> Result<Vec<Transcript>, DbError> {
        let q = query.trim();
        if q.is_empty() {
            return self.list_transcripts(false);
        }
        let like = format!("%{}%", q.replace('%', ""));
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, title, created_at, updated_at, transcript_text, notes_text, manual_notes,
                    ai_additions, instant_summary, tasks_json, template_id, folder_id, attendees,
                    audio_path, duration_ms, deleted_at
             FROM transcripts
             WHERE deleted_at IS NULL AND (
               title LIKE ?1 OR transcript_text LIKE ?1 OR notes_text LIKE ?1
               OR manual_notes LIKE ?1 OR ai_additions LIKE ?1 OR instant_summary LIKE ?1
               OR attendees LIKE ?1
             )
             ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map(params![like], row_to_transcript)?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r?);
        }
        Ok(out)
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, DbError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare("SELECT value FROM settings WHERE key = ?1")?;
        let mut rows = stmt.query(params![key])?;
        if let Some(row) = rows.next()? {
            return Ok(Some(row.get(0)?));
        }
        Ok(None)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), DbError> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }
}

fn migrate_transcripts_schema(conn: &Connection) -> Result<(), DbError> {
    let columns: Vec<String> = conn
        .prepare("PRAGMA table_info(transcripts)")?
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .collect();
    let add = |name: &str, ddl: &str| -> Result<(), DbError> {
        if !columns.iter().any(|c| c == name) {
            conn.execute_batch(ddl)?;
        }
        Ok(())
    };
    add("manual_notes", "ALTER TABLE transcripts ADD COLUMN manual_notes TEXT NOT NULL DEFAULT '';")?;
    add("ai_additions", "ALTER TABLE transcripts ADD COLUMN ai_additions TEXT NOT NULL DEFAULT '';")?;
    add(
        "instant_summary",
        "ALTER TABLE transcripts ADD COLUMN instant_summary TEXT NOT NULL DEFAULT '';",
    )?;
    add(
        "tasks_json",
        "ALTER TABLE transcripts ADD COLUMN tasks_json TEXT NOT NULL DEFAULT '[]';",
    )?;
    add(
        "template_id",
        "ALTER TABLE transcripts ADD COLUMN template_id TEXT NOT NULL DEFAULT 'general';",
    )?;
    add("folder_id", "ALTER TABLE transcripts ADD COLUMN folder_id TEXT;")?;
    add("attendees", "ALTER TABLE transcripts ADD COLUMN attendees TEXT NOT NULL DEFAULT '';")?;
    add("deleted_at", "ALTER TABLE transcripts ADD COLUMN deleted_at TEXT;")?;
    Ok(())
}

fn row_to_transcript(row: &rusqlite::Row<'_>) -> Result<Transcript, rusqlite::Error> {
    Ok(Transcript {
        id: row.get(0)?,
        title: row.get(1)?,
        created_at: row.get(2)?,
        updated_at: row.get(3)?,
        transcript_text: row.get(4)?,
        notes_text: row.get(5)?,
        manual_notes: row.get(6)?,
        ai_additions: row.get(7)?,
        instant_summary: row.get(8)?,
        tasks_json: row.get(9)?,
        template_id: row.get(10)?,
        folder_id: row.get(11)?,
        attendees: row.get(12)?,
        audio_path: row.get(13)?,
        duration_ms: row.get(14)?,
        deleted_at: row.get(15)?,
    })
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

#[allow(dead_code)]
pub fn parse_iso(s: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(s)
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn folders_and_attendees_roundtrip() {
        let dir = std::env::temp_dir().join(format!("notestack-test-{}", uuid::Uuid::new_v4()));
        let db = Database::open(dir.clone()).expect("open db");

        let folder = Folder {
            id: "f1".into(),
            name: "Customer calls".into(),
            color: "#0f5c4e".into(),
            created_at: now_iso(),
        };
        db.insert_folder(&folder).expect("insert folder");
        assert_eq!(db.list_folders().unwrap().len(), 1);

        let t = Transcript {
            id: "t1".into(),
            title: "Acme kickoff".into(),
            created_at: now_iso(),
            updated_at: now_iso(),
            transcript_text: "We talked about rollout.".into(),
            notes_text: String::new(),
            manual_notes: "- check security".into(),
            ai_additions: String::new(),
            instant_summary: String::new(),
            tasks_json: "[]".into(),
            template_id: "customer_call".into(),
            folder_id: Some("f1".into()),
            attendees: "Maya Chen, Jordan Lee".into(),
            audio_path: None,
            duration_ms: Some(120_000),
            deleted_at: None,
        };
        db.insert_transcript(&t).expect("insert transcript");

        let found = db.search_transcripts("Jordan").expect("search");
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].folder_id.as_deref(), Some("f1"));

        db.delete_folder("f1").expect("delete folder");
        let after = db.get_transcript("t1").unwrap().unwrap();
        assert!(after.folder_id.is_none());

        let _ = std::fs::remove_dir_all(dir);
    }
}
