import { useMemo, useState } from "react";
import {
  allRecipes,
  allTemplates,
  parseCustomRecipes,
  parseCustomTemplates,
} from "../lib/settings";
import type { AppSettings, MeetingRecipe, MeetingTemplate } from "../types";

interface Props {
  settings: AppSettings;
  onSaveSettings: (s: AppSettings) => void;
}

export function TemplatesRecipesPanel({ settings, onSaveSettings }: Props) {
  const [tab, setTab] = useState<"templates" | "recipes">("templates");

  const [tplLabel, setTplLabel] = useState("");
  const [tplDesc, setTplDesc] = useState("");
  const [tplSections, setTplSections] = useState(
    "## Context\n## Key Decisions\n## Open Questions\n## Next Steps",
  );

  const [recLabel, setRecLabel] = useState("");
  const [recDesc, setRecDesc] = useState("");
  const [recPrompt, setRecPrompt] = useState("");

  const [message, setMessage] = useState<string | null>(null);

  const templates = useMemo(() => allTemplates(settings), [settings]);
  const recipes = useMemo(() => allRecipes(settings), [settings]);

  const addTemplate = () => {
    if (!tplLabel.trim() || !tplSections.trim()) return;
    const custom = parseCustomTemplates(settings.custom_templates_json);
    const next: MeetingTemplate = {
      id: `custom_${Date.now()}`,
      label: tplLabel.trim(),
      description: tplDesc.trim() || "Custom meeting outline",
      sections: tplSections.trim(),
      builtIn: false,
    };
    onSaveSettings({
      ...settings,
      custom_templates_json: JSON.stringify([...custom, next]),
    });
    setTplLabel("");
    setTplDesc("");
    setMessage(`Saved template “${next.label}”.`);
  };

  const removeTemplate = (id: string) => {
    const custom = parseCustomTemplates(settings.custom_templates_json).filter(
      (t) => t.id !== id,
    );
    onSaveSettings({
      ...settings,
      custom_templates_json: JSON.stringify(custom),
    });
    setMessage("Removed custom template.");
  };

  const addRecipe = () => {
    if (!recLabel.trim() || !recPrompt.trim()) return;
    const custom = parseCustomRecipes(settings.custom_recipes_json);
    const next: MeetingRecipe = {
      id: `recipe_${Date.now()}`,
      label: recLabel.trim(),
      description: recDesc.trim() || "Custom AI recipe",
      prompt: recPrompt.trim(),
      builtIn: false,
    };
    onSaveSettings({
      ...settings,
      custom_recipes_json: JSON.stringify([...custom, next]),
    });
    setRecLabel("");
    setRecDesc("");
    setRecPrompt("");
    setMessage(`Saved recipe “${next.label}” — now available inside every meeting.`);
  };

  const removeRecipe = (id: string) => {
    const custom = parseCustomRecipes(settings.custom_recipes_json).filter(
      (r) => r.id !== id,
    );
    onSaveSettings({
      ...settings,
      custom_recipes_json: JSON.stringify(custom),
    });
    setMessage("Removed custom recipe.");
  };

  return (
    <div className="panel panel-wide">
      <div className="row between" style={{ alignItems: "flex-end", marginBottom: "1rem" }}>
        <div>
          <p className="ns-kicker">
            <span className="ns-kicker-num">Library</span>
            <span>—</span>
            <span>Local AI prompts</span>
          </p>
          <h2>Templates &amp; Recipes</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Shape how NoteStack enhances notes and create one-click AI recipes you can run on any meeting.
          </p>
        </div>
        <div className="segmented" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "templates"}
            className={tab === "templates" ? "active" : ""}
            onClick={() => setTab("templates")}
          >
            Templates ({templates.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "recipes"}
            className={tab === "recipes" ? "active" : ""}
            onClick={() => setTab("recipes")}
          >
            Recipes ({recipes.length})
          </button>
        </div>
      </div>

      {message && <p className="status status--success">{message}</p>}

      {tab === "templates" ? (
        <>
          <h3>Create custom template</h3>
          <div
            style={{
              padding: "1rem 1.15rem",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--ns-border)",
              background: "var(--ns-bg-elevated)",
              display: "flex",
              flexDirection: "column",
              gap: "0.7rem",
            }}
          >
            <div className="row" style={{ gap: "0.75rem" }}>
              <label style={{ flex: 1 }}>
                Template name
                <input
                  value={tplLabel}
                  onChange={(e) => setTplLabel(e.target.value)}
                  placeholder="e.g. Architecture review"
                />
              </label>
              <label style={{ flex: 1 }}>
                Short description
                <input
                  value={tplDesc}
                  onChange={(e) => setTplDesc(e.target.value)}
                  placeholder="What this outline focuses on"
                />
              </label>
            </div>
            <label>
              Section headings (one per line)
              <textarea
                rows={4}
                value={tplSections}
                onChange={(e) => setTplSections(e.target.value)}
                placeholder={"## Context\n## Trade-offs\n## Decision\n## Action Items"}
              />
            </label>
            <div className="row">
              <button
                type="button"
                className="accent sm"
                disabled={!tplLabel.trim() || !tplSections.trim()}
                onClick={addTemplate}
              >
                Save template
              </button>
            </div>
          </div>

          <h3>All templates</h3>
          <div className="card-grid">
            {templates.map((t) => (
              <div key={t.id} className="library-card">
                <div className="row between">
                  <strong>{t.label}</strong>
                  {t.builtIn ? (
                    <span className="mini-tag">Built-in</span>
                  ) : (
                    <button
                      type="button"
                      className="ghost sm"
                      onClick={() => removeTemplate(t.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <span className="muted small">{t.description}</span>
                <pre>{t.sections}</pre>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <h3>Create custom recipe</h3>
          <div
            style={{
              padding: "1rem 1.15rem",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--ns-border)",
              background: "var(--ns-bg-elevated)",
              display: "flex",
              flexDirection: "column",
              gap: "0.7rem",
            }}
          >
            <div className="row" style={{ gap: "0.75rem" }}>
              <label style={{ flex: 1 }}>
                Recipe title
                <input
                  value={recLabel}
                  onChange={(e) => setRecLabel(e.target.value)}
                  placeholder="e.g. Linear ticket draft"
                />
              </label>
              <label style={{ flex: 1 }}>
                Description
                <input
                  value={recDesc}
                  onChange={(e) => setRecDesc(e.target.value)}
                  placeholder="What it generates"
                />
              </label>
            </div>
            <label>
              Prompt instruction for Ollama
              <textarea
                rows={3}
                value={recPrompt}
                onChange={(e) => setRecPrompt(e.target.value)}
                placeholder="Turn the key product decisions and bugs discussed in this call into concise Linear tickets with acceptance criteria."
              />
            </label>
            <div className="row">
              <button
                type="button"
                className="accent sm"
                disabled={!recLabel.trim() || !recPrompt.trim()}
                onClick={addRecipe}
              >
                Save recipe
              </button>
            </div>
          </div>

          <h3>Available recipes</h3>
          <div className="card-grid">
            {recipes.map((r) => (
              <div key={r.id} className="library-card">
                <div className="row between">
                  <strong>{r.label}</strong>
                  {r.builtIn ? (
                    <span className="mini-tag">Built-in</span>
                  ) : (
                    <button
                      type="button"
                      className="ghost sm"
                      onClick={() => removeRecipe(r.id)}
                    >
                      Remove
                    </button>
                  )}
                </div>
                <span className="muted small">{r.description}</span>
                <p className="muted small" style={{ margin: "0.25rem 0 0", fontStyle: "italic" }}>
                  “{r.prompt}”
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
