import { useState } from "react";
import { saveSettings, testIntegrationConnector } from "../api";
import { useGoogleCalendar } from "../hooks/useGoogleCalendar";
import { formatInvokeError } from "../lib/errors";
import { normalizeSettings } from "../lib/settings";
import type { AppSettings } from "../types";

interface Props {
  settings: AppSettings;
  onSettingsChange: (s: AppSettings) => void;
}

type ConnectorId = "calendar" | "slack" | "notion" | "zapier" | "crm";

const CRM_HINTS = [
  { id: "hubspot", label: "HubSpot", hint: "Route Zapier → HubSpot contact or deal note" },
  { id: "attio", label: "Attio", hint: "Map action items and summaries to Attio records" },
  { id: "linear", label: "Linear", hint: "Create follow-up issues from extracted tasks" },
];

export function ConnectorsPanel({ settings, onSettingsChange }: Props) {
  const [draft, setDraft] = useState(normalizeSettings(settings));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<"info" | "success" | "error">("info");
  const [active, setActive] = useState<ConnectorId>("slack");

  const calendar = useGoogleCalendar(settings, onSettingsChange);

  const persist = async (next: AppSettings) => {
    const normalized = normalizeSettings(next);
    setDraft(normalized);
    await saveSettings(normalized);
    onSettingsChange(normalized);
  };

  const saveDraft = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await persist(draft);
      setMessageKind("success");
      setMessage("Connectors saved locally.");
    } finally {
      setBusy(false);
    }
  };

  const testConnector = async (channel: "slack" | "notion" | "zapier") => {
    setBusy(true);
    setMessage(null);
    try {
      await persist(draft);
      await testIntegrationConnector(channel);
      setMessageKind("success");
      setMessage(
        channel === "notion"
          ? "Notion credentials saved — use Share on any note to export a page."
          : `Test payload delivered to ${channel}.`,
      );
    } catch (e) {
      setMessageKind("error");
      setMessage(formatInvokeError(e));
    } finally {
      setBusy(false);
    }
  };

  const connectorConnected = (id: ConnectorId) => {
    switch (id) {
      case "calendar":
        return calendar.status?.connected ?? false;
      case "slack":
        return draft.slack_webhook_url.trim().length > 0;
      case "notion":
        return (
          draft.notion_integration_token.trim().length > 0 &&
          draft.notion_database_id.trim().length > 0
        );
      default:
        return draft.zapier_webhook_url.trim().length > 0;
    }
  };

  return (
    <div className="connectors-shell">
      <header className="connectors-head">
        <div>
          <p className="ns-kicker">
            <span className="ns-kicker-num">Connectors</span>
            <span>—</span>
            <span>Off by default</span>
          </p>
          <h2 className="ns-serif" style={{ margin: "0.3rem 0 0.25rem", fontSize: "2.1rem" }}>
            Share when you choose, <em>not by default.</em>
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            Credentials stay in your local SQLite database. Raw audio never leaves your Mac.
          </p>
        </div>
        <button type="button" className="accent sm" onClick={() => void saveDraft()} disabled={busy}>
          Save connectors
        </button>
      </header>

      <div className="connectors-layout">
        <nav className="connectors-nav" aria-label="Connector list">
          <ConnectorTab
            id="calendar"
            label="Google Calendar"
            sub="Briefs & prompts"
            active={active}
            connected={connectorConnected("calendar")}
            onSelect={setActive}
            glyph="◷"
          />
          <ConnectorTab
            id="slack"
            label="Slack"
            sub="Channel recaps"
            active={active}
            connected={connectorConnected("slack")}
            onSelect={setActive}
            glyph="#"
          />
          <ConnectorTab
            id="notion"
            label="Notion"
            sub="Database pages"
            active={active}
            connected={connectorConnected("notion")}
            onSelect={setActive}
            glyph="N"
          />
          <ConnectorTab
            id="zapier"
            label="Zapier"
            sub="Webhooks & CRMs"
            active={active}
            connected={connectorConnected("zapier")}
            onSelect={setActive}
            glyph="⚡"
          />
          <ConnectorTab
            id="crm"
            label="CRM & Linear"
            sub="Via Zapier hook"
            active={active}
            connected={connectorConnected("crm")}
            onSelect={setActive}
            glyph="↗"
          />
        </nav>

        <div className="connectors-detail panel">
          {active === "calendar" && (
            <>
              <h3 style={{ marginTop: 0 }}>Google Calendar</h3>
              <p className="muted small">
                Sync upcoming meetings for pre-call briefs and automatic note prompts. OAuth tokens stay on your Mac.
              </p>
              <p className="mono muted">
                Status:{" "}
                {calendar.status?.connected
                  ? `Connected${calendar.status.email ? ` as ${calendar.status.email}` : ""}`
                  : calendar.status?.client_id_configured
                    ? "Not connected"
                    : "Configure Google OAuth client ID in Settings first"}
              </p>
              <div className="row tight" style={{ marginTop: "0.75rem" }}>
                {!calendar.status?.connected ? (
                  <button
                    type="button"
                    className="accent sm"
                    disabled={busy || !calendar.status?.client_id_configured}
                    onClick={() => void calendar.connect()}
                  >
                    Connect Google
                  </button>
                ) : (
                  <button
                    type="button"
                    className="secondary sm"
                    disabled={busy}
                    onClick={() => void calendar.disconnect()}
                  >
                    Disconnect
                  </button>
                )}
                <button
                  type="button"
                  className="secondary sm"
                  disabled={busy || !calendar.status?.connected}
                  onClick={async () => {
                    await calendar.syncNow();
                    setMessageKind("success");
                    setMessage("Calendar synced.");
                  }}
                >
                  Sync now
                </button>
              </div>
            </>
          )}

          {active === "slack" && (
            <>
              <h3 style={{ marginTop: 0 }}>Slack incoming webhook</h3>
              <p className="muted small">
                Post clean summaries to a channel manually from any note, or automatically after Enhance.
              </p>
              <label>
                Webhook URL
                <input
                  type="password"
                  autoComplete="off"
                  value={draft.slack_webhook_url}
                  onChange={(e) =>
                    setDraft({ ...draft, slack_webhook_url: e.target.value })
                  }
                  placeholder="https://hooks.slack.com/services/…"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.slack_auto_post_on_enhance}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      slack_auto_post_on_enhance: e.target.checked,
                    })
                  }
                />
                Auto-post summary after Enhance notes
              </label>
              <button
                type="button"
                className="secondary sm"
                disabled={busy || !draft.slack_webhook_url.trim()}
                onClick={() => void testConnector("slack")}
              >
                Send test message
              </button>
            </>
          )}

          {active === "notion" && (
            <>
              <h3 style={{ marginTop: 0 }}>Notion database</h3>
              <p className="muted small">
                Export enhanced notes as pages in your Notion workspace. Create an internal integration and share your database with it.
              </p>
              <label>
                Integration token
                <input
                  type="password"
                  autoComplete="off"
                  value={draft.notion_integration_token}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notion_integration_token: e.target.value,
                    })
                  }
                  placeholder="secret_…"
                />
              </label>
              <label style={{ marginTop: "0.7rem" }}>
                Database ID
                <input
                  value={draft.notion_database_id}
                  onChange={(e) =>
                    setDraft({ ...draft, notion_database_id: e.target.value })
                  }
                  placeholder="32-character database id"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.notion_auto_post_on_enhance}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      notion_auto_post_on_enhance: e.target.checked,
                    })
                  }
                />
                Auto-export after Enhance notes
              </label>
              <button
                type="button"
                className="secondary sm"
                disabled={
                  busy ||
                  !draft.notion_integration_token.trim() ||
                  !draft.notion_database_id.trim()
                }
                onClick={() => void testConnector("notion")}
              >
                Validate credentials
              </button>
            </>
          )}

          {active === "zapier" && (
            <>
              <h3 style={{ marginTop: 0 }}>Zapier catch hook</h3>
              <p className="muted small">
                Send structured JSON (summary, tasks, markdown, transcript excerpt) to any Zapier workflow.
              </p>
              <label>
                Webhook URL
                <input
                  type="password"
                  autoComplete="off"
                  value={draft.zapier_webhook_url}
                  onChange={(e) =>
                    setDraft({ ...draft, zapier_webhook_url: e.target.value })
                  }
                  placeholder="https://hooks.zapier.com/hooks/catch/…"
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.zapier_auto_post_on_enhance}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      zapier_auto_post_on_enhance: e.target.checked,
                    })
                  }
                />
                Auto-send after Enhance notes
              </label>
              <button
                type="button"
                className="secondary sm"
                disabled={busy || !draft.zapier_webhook_url.trim()}
                onClick={() => void testConnector("zapier")}
              >
                Send test payload
              </button>
            </>
          )}

          {active === "crm" && (
            <>
              <h3 style={{ marginTop: 0 }}>CRM &amp; issue trackers</h3>
              <p className="muted small">
                Route enhanced notes and tasks into HubSpot, Attio, Salesforce, or Linear through your Zapier webhook so nothing touches third-party clouds until you wire it.
              </p>
              <ul className="event-list">
                {CRM_HINTS.map((row) => (
                  <li key={row.id}>
                    <div>
                      <strong style={{ display: "block", fontSize: "0.86rem" }}>{row.label}</strong>
                      <span className="muted small">{row.hint}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mono muted" style={{ margin: 0 }}>
                Trigger on event: meeting_notes_enhanced
              </p>
            </>
          )}
        </div>
      </div>

      {message && (
        <p className={`status status--${messageKind}`} style={{ marginTop: "0.85rem" }}>
          {message}
        </p>
      )}
    </div>
  );
}

function ConnectorTab({
  id,
  label,
  sub,
  glyph,
  active,
  connected,
  onSelect,
}: {
  id: ConnectorId;
  label: string;
  sub: string;
  glyph: string;
  active: ConnectorId;
  connected: boolean;
  onSelect: (id: ConnectorId) => void;
}) {
  return (
    <button
      type="button"
      className={`connectors-tab${active === id ? " active" : ""}`}
      onClick={() => onSelect(id)}
    >
      <span className="connectors-glyph" aria-hidden>
        {glyph}
      </span>
      <span className="connectors-tab-text">
        <span className="connectors-tab-label">{label}</span>
        <span className="muted small">{sub}</span>
      </span>
      <span
        className={`connectors-dot${connected ? " on" : ""}`}
        title={connected ? "Configured" : "Not configured"}
      />
    </button>
  );
}