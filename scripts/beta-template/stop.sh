#!/usr/bin/env bash
# Stops the processes ./start.sh recorded in .run/beta.pids, and nothing else.
# Each recorded process is checked first: it must still be the one that was started (same pid and start time),
# so a pid that was reused by another program is left alone. Safe to run twice.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PIDS="$ROOT/.run/beta.pids"

started_at() { ps -p "$1" -o lstart= 2>/dev/null | sed 's/^ *//;s/ *$//'; }

if [[ ! -s "$PIDS" ]]; then
  echo "Nothing to stop: no processes are recorded."
  rm -f "$PIDS"
  exit 0
fi

status=0
while IFS='|' read -r pid name stamp; do
  [[ -n "$pid" ]] || continue
  now="$(started_at "$pid")"
  if [[ -z "$now" ]]; then
    echo "$name (pid $pid): already stopped"
  elif [[ "$now" != "$stamp" ]]; then
    echo "$name (pid $pid): the pid now belongs to another program; left alone"
  else
    kill "$pid" 2>/dev/null
    for _ in $(seq 1 50); do [[ -z "$(started_at "$pid")" ]] && break; sleep 0.1; done
    if [[ -n "$(started_at "$pid")" ]]; then
      kill -9 "$pid" 2>/dev/null
      sleep 0.2
    fi
    if [[ -n "$(started_at "$pid")" ]]; then echo "$name (pid $pid): could not be stopped" >&2; status=1; else echo "$name (pid $pid): stopped"; fi
  fi
done <"$PIDS"

[[ $status -eq 0 ]] && rm -f "$PIDS"
exit $status
