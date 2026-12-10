"""Vercel entry point for the request-scoped FastAPI service."""

import os

os.environ["ROADPATCH_SERVERLESS"] = "1"

from backend.app import app as app  # noqa: E402
