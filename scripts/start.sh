#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec .venv/bin/python -m uvicorn backend.app:app --host "${ROADPATCH_HOST:-127.0.0.1}" --port "${ROADPATCH_PORT:-3000}"
