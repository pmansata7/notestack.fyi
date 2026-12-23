import { openUrl } from "@tauri-apps/plugin-opener";
import { conferenceLabel } from "../lib/conference";
import { NoteStackLogo } from "./NoteStackLogo";
import type { MeetingAlert } from "../types";

interface Props {
  alert: MeetingAlert;
  onTakeNotes: () => void;
  onDismiss: () => void;
}

function reasonLine(alert: MeetingAlert): string {
  if (alert.reason === "upcoming") return "Starting soon";
  if (alert.reason === "started") return "Happening now";
  return "Meeting detected";
}

export function MeetingPrompt({ alert, onTakeNotes, onDismiss }: Props) {
  const platform = conferenceLabel(alert.conference_type);

  return (
    <div className="meeting-prompt" role="dialog" aria-label="Meeting detected">
      <div>
        <div className="row between" style={{ marginBottom: "0.3rem" }}>
          <NoteStackLogo height={18} variant="light" />
          <p className="ns-kicker">
            <span className="ns-kicker-num">{reasonLine(alert)}</span>
            <span>·</span>
            <span>{platform}</span>
          </p>
        </div>
        <strong style={{ display: "block", fontSize: "0.95rem", marginTop: "0.25rem" }}>
          {alert.title}
        </strong>
        {alert.attendees && (
          <span className="muted small" style={{ display: "block", marginTop: "0.1rem" }}>
            {alert.attendees}
          </span>
        )}
      </div>
      <div className="row tight">
        <button type="button" className="accent sm" onClick={onTakeNotes}>
          Take notes
        </button>
        {alert.meeting_url && (
          <button
            type="button"
            className="secondary sm"
            onClick={() => void openUrl(alert.meeting_url!)}
          >
            Join call
          </button>
        )}
        <button type="button" className="ghost sm" onClick={onDismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}
