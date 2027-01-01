#!/bin/sh
# Uploads the calendar's functions to Supabase. Run by GitHub after every change to main.
# Needs SUPABASE_ACCESS_TOKEN (only "Edge Functions: read and write") and SUPABASE_URL.
# Functions that are not from this calendar stay as they are: nothing is ever removed.
set -eu
ref=$(printf '%s' "${SUPABASE_URL:-}" | sed -nE 's#^https://([a-z0-9]{20})\.supabase\.co/?$#\1#p')
if [ -z "$ref" ]; then
  echo "::error::The variable VITE_SUPABASE_URL is missing or not of the form https://YOUR-PROJECT.supabase.co"
  exit 1
fi
export DO_NOT_TRACK=1 SUPABASE_TELEMETRY_DISABLED=1
for name in cal-reminders cal-preview cal-flight; do
  npx --yes supabase@3.8.0 functions deploy "$name" --remote="$ref" --use-api --yes "$@"
done
