export interface Folder {
  id: string;
  name: string;
  color: string;
  created_at: string;
}

export interface Transcript {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  transcript_text: string;
  notes_text: string;
  manual_notes: string;
  ai_additions: string;
  instant_summary: string;
  tasks_json: string;
  template_id: string;
  folder_id: string | null;
  attendees: string;
  audio_path: string | null;
  duration_ms: number | null;
  deleted_at: string | null;
}

export interface MeetingTask {
  title: string;
  assignee: string | null;
  done: boolean;
}

export interface MeetingTemplate {
  id: string;
  label: string;
  description: string;
  sections: string;
  builtIn?: boolean;
}

export interface MeetingRecipe {
  id: string;
  label: string;
  description: string;
  prompt: string;
  builtIn?: boolean;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type ConferenceType = "zoom" | "teams" | "meet" | "webex" | "other";

export interface CalendarEvent {
  id: string;
  title: string;
  starts_at: string;
  duration_minutes: number;
  attendees: string;
  meeting_url?: string | null;
  conference_type?: ConferenceType | string | null;
  source?: "google" | "local" | string;
}

export interface AppSettings {
  ollama_base_url: string;
  default_model: string;
  onboarding_complete: boolean;
  auto_enhance_on_stop: boolean;
  auto_instant_summary: boolean;
  delete_audio_after_transcribe: boolean;
  floating_pane_visible: boolean;
  meeting_reminder_minutes: number;
  default_template_id: string;
  calendar_events_json: string;
  dictation_enabled: boolean;
  transcription_model: string;
  auto_transcribe_on_stop: boolean;
  google_oauth_client_id: string;
  meeting_popup_enabled: boolean;
  identify_speakers: boolean;
  slack_webhook_url: string;
  slack_auto_post_on_enhance: boolean;
  notion_integration_token: string;
  notion_database_id: string;
  notion_auto_post_on_enhance: boolean;
  zapier_webhook_url: string;
  zapier_auto_post_on_enhance: boolean;
  custom_templates_json: string;
  custom_recipes_json: string;
}

export type ShareChannel = "slack" | "notion" | "zapier";

export interface ShareResult {
  channel: string;
  ok: boolean;
  message: string;
}

export interface GoogleCalendarStatus {
  connected: boolean;
  email: string | null;
  last_sync_at: string | null;
  client_id_configured: boolean;
}

export interface ForegroundMeeting {
  kind: ConferenceType | string;
  label: string;
}

export interface MeetingAlert {
  id: string;
  title: string;
  reason: "upcoming" | "started" | "detected";
  conference_type?: ConferenceType | string | null;
  meeting_url?: string | null;
  attendees?: string;
}

export interface OllamaModel {
  name: string;
  modified_at?: string | null;
  size?: number | null;
}

export interface OllamaStatus {
  connected: boolean;
  message: string;
}

export interface OllamaPullProgress {
  status: string;
  completed?: number | null;
  total?: number | null;
}

export interface HardwareHints {
  available_disk_bytes: number;
  total_memory_bytes: number;
  available_memory_bytes: number;
}

export interface OllamaInstallStatus {
  installed: boolean;
  message: string;
}

export const FOLDER_COLORS = [
  "#0f5c4e",
  "#9a3412",
  "#1e40af",
  "#6d28d9",
  "#a16207",
  "#475569",
] as const;

export const MEETING_TEMPLATES: MeetingTemplate[] = [
  {
    id: "general",
    label: "General meeting",
    description: "Balanced summary, decisions, highlights, and action items.",
    sections: "## Summary\n## Key Decisions\n## Discussion Highlights\n## Action Items",
    builtIn: true,
  },
  {
    id: "weekly_sync",
    label: "Weekly sync",
    description: "Decisions, team updates, open questions, and owners.",
    sections: "## Decisions\n## Key Updates\n## Open Questions\n## Action Items",
    builtIn: true,
  },
  {
    id: "one_on_one",
    label: "1:1",
    description: "Wins, blockers, feedback, growth, and follow-ups.",
    sections: "## Wins & Updates\n## Blockers & Feedback\n## Career / Growth\n## Action Items",
    builtIn: true,
  },
  {
    id: "customer_call",
    label: "Customer call",
    description: "Goals, product feedback, pain points, and next steps.",
    sections: "## Context & Goals\n## Key Feedback & Pain Points\n## Commitments & Risks\n## Next Steps",
    builtIn: true,
  },
  {
    id: "sales_call",
    label: "Sales call",
    description: "Use case, stakeholders, objections, timeline, and next steps.",
    sections: "## Prospect Goals & Use Case\n## Stakeholders & Timeline\n## Objections & Questions\n## Next Steps",
    builtIn: true,
  },
  {
    id: "standup",
    label: "Standup",
    description: "Completed work, today's focus, and blockers.",
    sections: "## Completed\n## Today's Focus\n## Blockers",
    builtIn: true,
  },
  {
    id: "investor_pitch",
    label: "Investor pitch",
    description: "Pitch highlights, investor questions, diligence, and follow-ups.",
    sections: "## Pitch Highlights\n## Investor Questions & Concerns\n## Diligence Requests\n## Follow-ups",
    builtIn: true,
  },
  {
    id: "user_research",
    label: "User research",
    description: "Participant context, direct quotes, friction points, takeaways.",
    sections: "## Participant Context\n## Key Observations & Quotes\n## Friction Points\n## Product Takeaways",
    builtIn: true,
  },
  {
    id: "interview",
    label: "Interview",
    description: "Background, strengths, deep-dive signals, and recommendation.",
    sections: "## Background & Strengths\n## Deep-Dive Notes\n## Concerns & Open Questions\n## Recommendation",
    builtIn: true,
  },
];

export const BUILT_IN_RECIPES: MeetingRecipe[] = [
  {
    id: "follow-up-email",
    label: "Draft follow-up email",
    description: "Ready-to-send recap email with key decisions and next steps.",
    prompt:
      "Write a crisp, warm, ready-to-send follow-up email to the attendees summarizing what we aligned on and listing clear next steps with owners and dates if mentioned. Include a concise subject line.",
    builtIn: true,
  },
  {
    id: "slack-update",
    label: "Write Slack recap",
    description: "Short scannable summary formatted for a team channel.",
    prompt:
      "Write a tight, scannable Slack update (under 180 words) with TL;DR, Key Decisions, and Action Items using clean bullet points.",
    builtIn: true,
  },
  {
    id: "decisions-owners",
    label: "Decisions & owners",
    description: "Pull out every firm decision and who owns each follow-up.",
    prompt:
      "List every explicit decision made in this meeting, who owns each follow-up, and any unresolved items that still need an owner.",
    builtIn: true,
  },
  {
    id: "customer-objections",
    label: "Objections & risks",
    description: "Surface concerns, pushback, and open risks from the call.",
    prompt:
      "Identify every objection, hesitation, open risk, or unanswered question raised during this meeting, along with suggested ways to address each one.",
    builtIn: true,
  },
  {
    id: "coaching-feedback",
    label: "Meeting coaching",
    description: "Private critique on clarity, pacing, and questions asked.",
    prompt:
      "Give concise, constructive coaching feedback on how this meeting went: what worked well, missed opportunities to probe deeper, and 2–3 concrete tips for the next call.",
    builtIn: true,
  },
];

export const LIVE_SKILLS: { id: string; label: string }[] = [
  { id: "catch-up", label: "Catch up" },
  { id: "summarize", label: "Summarize so far" },
  { id: "action-items", label: "Action items" },
  { id: "follow-up-questions", label: "Follow-up questions" },
];
