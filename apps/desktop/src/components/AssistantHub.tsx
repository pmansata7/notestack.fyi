import { useMemo, useState } from "react";
import { generateDailyDigest, generateMeetingPrep } from "../api";
import { useGoogleCalendar } from "../hooks/useGoogleCalendar";
import { conferenceLabel } from "../lib/conference";
import { formatInvokeError } from "../lib/errors";
import { parseCalendarEvents } from "../lib/settings";
import type { AppSettings, Transcript } from "../types";
import { MarkdownNote } from "./MarkdownNote";

interface Props {
  settings: AppSettings;
  transcripts: Transcript[];
  onSaveSettings: (s: AppSettings) => void;
  onStartRecordingForEvent: (title: string, attendees?: string) => void;
}

export function AssistantHub({
  settings,
  transcripts,
  onSaveSettings,
  onStartRecordingForEvent,
}: Props) {
  const [digest, setDigest] = useState<string | null>(null);
  const [prep, setPrep] = useState<{ title: string; body: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newEventTitle, setNewEventTitle] = useState("");
  const [newEventWhen, setNewEventWhen] = useState("");
  const [newEventAttendees, setNewEventAttendees] = useState("");

  const calendar = useGoogleCalendar(settings, onSaveSettings);

  const events = useMemo(
    () => parseCalendarEvents(settings.calendar_events_json),
    [settings.calendar_events_json],
  );

  const upcoming = useMemo(() => {
    const now = Date.now();
    return events
      .filter((e) => new Date(e.starts_at).getTime() >= now - 60_000)
      .sort(
        (a, b) =>
          new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
      )
      .slice(0, 8);
  }, [events]);

  const addEvent = () => {
    if (!newEventTitle.trim() || !newEventWhen) return;
    const next = [
      ...events,
      {
        id: crypto.randomUUID(),
        title: newEventTitle.trim(),
        starts_at: new Date(newEventWhen).toISOString(),
        duration_minutes: 30,
        attendees: newEventAttendees.trim(),
        source: "local",
      },
    ];
    onSaveSettings({
      ...settings,
      calendar_events_json: JSON.stringify(next),
    });
    setNewEventTitle("");
    setNewEventWhen("");
    setNewEventAttendees("");
  };

  const runDigest = async () => {
    setBusy("digest");
    try {
      setDigest(await generateDailyDigest(settings.default_model));
    } catch (e) {
      setDigest(`Error: ${formatInvokeError(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const runPrep = async (title: string) => {
    setBusy(`prep:${title}`);
    try {
      const body = await generateMeetingPrep(title, settings.default_model);
      setPrep({ title, body });
    } catch (e) {
      setPrep({ title, body: `Error: ${formatInvokeError(e)}` });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="hub-grid">
      <section className="hub-card">
        <div className="row between" style={{ marginBottom: "0.5rem" }}>
          <div>
            <h3>Calendar &amp; upcoming</h3>
            <p className="muted small" style={{ margin: 0 }}>
              Connect Google Calendar for meeting prompts and pre-call briefs.
            </p>
          </div>
          <div className="row tight">
            {calendar.status?.connected ? (
              <>
                <button
                  type="button"
                  className="secondary sm"
                  disabled={calendar.busy}
                  onClick={() => void calendar.syncNow()}
                >
                  Sync
                </button>
                <button
                  type="button"
                  className="ghost sm"
                  disabled={calendar.busy}
                  onClick={() => void calendar.disconnect()}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                type="button"
                className="secondary sm"
                disabled={calendar.busy || !calendar.status?.client_id_configured}
                onClick={() => void calendar.connect()}
              >
                Connect Google
              </button>
            )}
          </div>
        </div>

        {calendar.status?.connected && (
          <p className="mono muted" style={{ margin: "0 0 0.5rem" }}>
            {calendar.status.email ?? "Google Calendar"}
            {calendar.status.last_sync_at
              ? ` · synced ${new Date(calendar.status.last_sync_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
              : ""}
          </p>
        )}
        {!calendar.status?.client_id_configured && (
          <p className="muted small" style={{ margin: "0.35rem 0 0.75rem" }}>
            Add a Google OAuth client ID in Settings to enable calendar sync, or add meetings manually below.
          </p>
        )}
        {calendar.error && <p className="error">{calendar.error}</p>}

        <ul className="event-list">
          {upcoming.length === 0 && (
            <li className="muted small">No upcoming meetings scheduled.</li>
          )}
          {upcoming.map((e) => (
            <li key={e.id}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: "0.88rem", display: "block" }}>{e.title}</strong>
                <span className="mono muted">
                  {new Date(e.starts_at).toLocaleString([], {
                    weekday: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}{" "}
                  · {e.duration_minutes}m
                  {e.conference_type ? ` · ${conferenceLabel(e.conference_type)}` : ""}
                  {e.attendees ? ` · ${e.attendees}` : ""}
                </span>
              </div>
              <div className="row tight" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  className="secondary sm"
                  onClick={() => void runPrep(e.title)}
                  disabled={Boolean(busy)}
                >
                  {busy === `prep:${e.title}` ? "Briefing…" : "Brief"}
                </button>
                <button
                  type="button"
                  className="accent sm"
                  onClick={() => onStartRecordingForEvent(e.title, e.attendees)}
                >
                  Take notes
                </button>
              </div>
            </li>
          ))}
        </ul>

        <h3 style={{ marginTop: "1.1rem" }}>Add meeting</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
          <div className="row tight">
            <input
              style={{ marginTop: 0, flex: 1.2 }}
              placeholder="Meeting title"
              value={newEventTitle}
              onChange={(ev) => setNewEventTitle(ev.target.value)}
            />
            <input
              style={{ marginTop: 0, flex: 1 }}
              type="datetime-local"
              value={newEventWhen}
              onChange={(ev) => setNewEventWhen(ev.target.value)}
            />
          </div>
          <div className="row tight">
            <input
              style={{ marginTop: 0, flex: 1 }}
              placeholder="Attendees (optional, comma-separated)"
              value={newEventAttendees}
              onChange={(ev) => setNewEventAttendees(ev.target.value)}
            />
            <button
              type="button"
              className="secondary sm"
              disabled={!newEventTitle.trim() || !newEventWhen}
              onClick={addEvent}
            >
              Add event
            </button>
          </div>
        </div>
      </section>

      <div style={{ display: "flex", flexDirection: "column", gap: "1.1rem" }}>
        <section className="hub-card">
          <h3>Meeting brief</h3>
          <p className="muted small" style={{ margin: "0 0 0.75rem" }}>
            Pulls decisions, open threads, and agenda ideas from your past local notes before you join.
          </p>
          {prep ? (
            <div className="digest-output">
              <strong style={{ display: "block", marginBottom: "0.45rem" }}>
                {prep.title}
              </strong>
              <MarkdownNote content={prep.body} />
            </div>
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              Click <strong>Brief</strong> on any upcoming event to prepare.
              {transcripts.length > 0 && (
                <> Context draws from {transcripts.length} local meeting{transcripts.length === 1 ? "" : "s"}.</>
              )}
            </p>
          )}
        </section>

        <section className="hub-card">
          <div className="row between" style={{ marginBottom: "0.5rem" }}>
            <div>
              <h3>Daily digest</h3>
              <p className="muted small" style={{ margin: 0 }}>
                Roll-up of recent highlights, decisions, and action items.
              </p>
            </div>
            <button
              type="button"
              className="accent sm"
              onClick={() => void runDigest()}
              disabled={Boolean(busy)}
            >
              {busy === "digest" ? "Generating…" : "Generate"}
            </button>
          </div>
          {digest && (
            <div className="digest-output">
              <MarkdownNote content={digest} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
