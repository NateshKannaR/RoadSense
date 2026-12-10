import os
import tempfile
from pathlib import Path

# Isolate API test writes from the running application.
_TEST_STORAGE = tempfile.TemporaryDirectory(prefix="roadpatch-tests-")
os.environ["ROADPATCH_DB"] = str(Path(_TEST_STORAGE.name) / "test.sqlite")
