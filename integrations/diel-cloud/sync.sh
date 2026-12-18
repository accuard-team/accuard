#!/usr/bin/env bash
# Copy the Python client into the skill. `sync.sh --check` only reports whether it is current.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
from="$here/../../python/src/accuard"
to="$here/skills/accuard-pay/accuard"
if [[ "${1:-}" == "--check" ]]; then
  diff -r -x __pycache__ "$from" "$to"
  exit
fi
rm -rf "$to"
mkdir -p "$to"
cp "$from"/*.py "$from/py.typed" "$to/"
