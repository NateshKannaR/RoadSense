#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
python_command="${PYTHON:-python3}"
"$python_command" -c 'import sys; sys.exit(0 if (3, 11) <= sys.version_info[:2] <= (3, 14) else "Use Python 3.11–3.14, preferably 3.12.")'
"$python_command" -m venv .venv
.venv/bin/python -m pip install -r backend/requirements-dev.txt
npm --prefix frontend ci --no-audit --no-fund
npm --prefix frontend run build
