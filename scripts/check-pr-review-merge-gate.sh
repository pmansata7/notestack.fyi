#!/usr/bin/env bash
# Refuse merge when reviewDecision is CHANGES_REQUESTED, unless:
# - review-false-high adjudication label is set, or
# - the latest PR risk review has no material ### Blockers (procedural CI-wait lines ignored), and
# - score is <= PR_RISK_AUTO_MERGE_MAX_SCORE (default 95).
set -euo pipefail

PR="${1:?usage: check-pr-review-merge-gate.sh <pr-number>}"
export GH_REPO="${GH_REPO:?GH_REPO must be set}"

max_score="${PR_RISK_AUTO_MERGE_MAX_SCORE:-95}"

decision="$(gh pr view "$PR" --json reviewDecision -q .reviewDecision)"
if [ "$decision" != "CHANGES_REQUESTED" ]; then
  echo "reviewDecision=${decision:-<empty>}; merge review gate passed."
  exit 0
fi

if gh pr view "$PR" --json labels -q '.labels[].name' | grep -qxF 'review-false-high'; then
  echo "review-false-high label set; proceeding despite CHANGES_REQUESTED."
  exit 0
fi

latest_risk_body="$(
  gh api "repos/${GH_REPO}/pulls/${PR}/reviews" --paginate \
    --jq '[.[] | select(.body != null and (.body | startswith("## PR risk review")))] | sort_by(.submitted_at) | last | .body // empty'
)"

if [ -z "$latest_risk_body" ]; then
  echo "CHANGES_REQUESTED but no PR risk review found; not merging."
  exit 1
fi

blocker_count="$(
  printf '%s' "$latest_risk_body" | awk '
    /^### Blockers$/ { in_blockers = 1; next }
    /^### / { in_blockers = 0 }
    in_blockers && /^- / {
      text = substr($0, 3)
      lower = tolower(text)
      if (lower !~ /required checks still pending|checks pending|mergeable_state|early opened review|do not auto-approve until green/) {
        count++
      }
    }
    END { print count + 0 }
  '
)"
if [ "$blocker_count" -gt 0 ]; then
  echo "PR risk review lists ${blocker_count} blocker(s); not merging."
  exit 1
fi

parsed_score="$(
  printf '%s' "$latest_risk_body" | sed -n 's/.*\*\*Score:\*\* \([0-9][0-9]*\)\/100.*/\1/p' | head -1
)"
if [ -z "$parsed_score" ]; then
  echo "CHANGES_REQUESTED but could not parse **Score:** from PR risk review; not merging."
  exit 1
fi

if [ "$parsed_score" -le "$max_score" ]; then
  echo "PR risk score ${parsed_score}/100 <= max ${max_score}; proceeding despite CHANGES_REQUESTED."
  exit 0
fi

echo "PR risk score ${parsed_score}/100 > max ${max_score}; not merging."
exit 1