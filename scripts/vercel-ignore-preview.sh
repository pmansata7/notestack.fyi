#!/usr/bin/env bash
set -euo pipefail
if [ "${VERCEL_ENV:-}" = "production" ]; then
  exit 1
fi
exit 0
