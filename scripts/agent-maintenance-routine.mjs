#!/usr/bin/env node
/**
 * Non-destructive weekly agent maintenance checks.
 * Invoked by .github/workflows/agent-maintenance-routine.yml
 * Does not delete code or open PRs automatically.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const requiredDocs = [
  "docs/PRODUCT.md",
  "docs/DESIGN.md",
  "docs/SECURITY.md",
  "docs/AGENT-TOOLS.md",
  ".cursor/skills/verify/SKILL.md",
];

let failed = false;

for (const rel of requiredDocs) {
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    console.error(`MISSING required agent doc: ${rel}`);
    failed = true;
  }
}
if (!failed) {
  console.log("OK: agent documentation files present.");
}

// Broken relative markdown links in docs/ (simple heuristic)
const linkRe = /\]\((\.\.?\/[^)]+)\)/g;
for (const file of walkDocs(path.join(root, "docs"))) {
  const text = fs.readFileSync(file, "utf8");
  for (const match of text.matchAll(linkRe)) {
    const target = match[1].split("#")[0];
    const resolved = path.normalize(path.join(path.dirname(file), target));
    if (!fs.existsSync(resolved)) {
      console.warn(
        `WARN: possible broken link in ${path.relative(root, file)} → ${target}`,
      );
    }
  }
}

// CI flake signal: failed runs in last 14 days (informational)
if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_REPOSITORY) {
  try {
    const raw = execFileSync(
      "gh",
      [
        "run",
        "list",
        "-R",
        process.env.GITHUB_REPOSITORY,
        "--workflow=ci.yml",
        "--json=createdAt,conclusion,displayTitle",
        "--limit=40",
      ],
      { encoding: "utf8" },
    );
    const runs = JSON.parse(raw);
    const failures = runs.filter((r) => r.conclusion === "failure");
    const successes = runs.filter((r) => r.conclusion === "success");
    console.log(
      `CI sample (last ${runs.length} ci.yml runs): ${successes.length} success, ${failures.length} failure.`,
    );
    if (failures.length > 0) {
      console.log(
        "Recent failures (title only — investigate flakes; goal p90 green):",
      );
      for (const f of failures.slice(0, 5)) {
        console.log(`  - ${f.createdAt.slice(0, 10)} ${f.displayTitle}`);
      }
    }
  } catch (e) {
    console.warn("WARN: could not query CI history via gh:", e.message);
  }
}

process.exit(failed ? 1 : 0);

function walkDocs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) out.push(...walkDocs(p));
    else if (name.endsWith(".md")) out.push(p);
  }
  return out;
}