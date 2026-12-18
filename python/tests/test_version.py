"""Every version the client reports must be the one it is released as."""

import json
import subprocess
import sys
import unittest
from pathlib import Path

import accuard
from accuard import server

ROOT = Path(__file__).resolve().parents[2]
PYPROJECT = ROOT / "python/pyproject.toml"
API_PACKAGE = ROOT / "apps/api/package.json"


class Versions(unittest.TestCase):
    def test_cli_prints_the_package_version(self):
        done = subprocess.run([sys.executable, "-m", "accuard.cli", "--version"],
                              capture_output=True, text=True,
                              env={"PYTHONPATH": str(Path(accuard.__file__).parents[1])})
        self.assertEqual(done.stdout.split(), ["accuard", accuard.__version__], done.stderr)

    @unittest.skipUnless(PYPROJECT.exists(), "needs the Accuard repository")
    def test_pyproject_takes_the_version_from_the_package(self):
        try:
            import tomllib
        except ImportError:  # Python < 3.11
            self.skipTest("needs tomllib")
        config = tomllib.loads(PYPROJECT.read_text())
        self.assertNotIn("version", config["project"])
        self.assertIn("version", config["project"]["dynamic"])
        self.assertEqual(config["tool"]["setuptools"]["dynamic"]["version"],
                         {"attr": "accuard.__version__"})

    @unittest.skipUnless(API_PACKAGE.exists(), "needs the Accuard repository")
    def test_the_fetched_server_is_the_one_in_this_repository(self):
        self.assertEqual(server.SERVER_VERSION, json.loads(API_PACKAGE.read_text())["version"])


if __name__ == "__main__":
    unittest.main()
