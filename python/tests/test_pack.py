"""The copy of the client inside the Diel Cloud pack must match this package, and run."""

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / "integrations/diel-cloud"


@unittest.skipUnless(PACK.exists(), "needs the Accuard repository")
class Pack(unittest.TestCase):
    def test_the_bundled_client_is_current(self):
        done = subprocess.run([str(PACK / "sync.sh"), "--check"], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, "run integrations/diel-cloud/sync.sh\n" + done.stdout)

    def test_it_runs_from_any_folder_with_nothing_installed(self):
        with tempfile.TemporaryDirectory() as elsewhere:
            done = subprocess.run(
                [sys.executable, "-I", "-B", str(PACK / "skills/accuard-pay/run.py"), "--version"],
                cwd=elsewhere, capture_output=True, text=True)
        self.assertEqual((done.returncode, done.stdout.split()[:1]), (0, ["accuard"]), done.stderr)
