"""The Diel Cloud pack: its copy of the client is current, it runs, and SKILL.md matches the CLI."""

import os
import re
import shlex
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from accuard import cli

ROOT = Path(__file__).resolve().parents[2]
PACK = ROOT / "integrations/diel-cloud"
SKILL = PACK / "skills/accuard-pay"


def run_pack(*argv, env=None):
    with tempfile.TemporaryDirectory() as elsewhere:
        return subprocess.run([sys.executable, "-I", str(SKILL / "run.py"), *argv],
                              cwd=elsewhere, capture_output=True, text=True, env=env)


@unittest.skipUnless(PACK.exists(), "needs the Accuard repository")
class Pack(unittest.TestCase):
    def setUp(self):
        self.text = (SKILL / "SKILL.md").read_text(encoding="utf-8")

    def test_the_bundled_client_is_current(self):
        done = subprocess.run([str(PACK / "sync.sh"), "--check"], capture_output=True, text=True)
        self.assertEqual(done.returncode, 0, "run integrations/diel-cloud/sync.sh\n" + done.stdout)

    def test_it_runs_from_any_folder_with_nothing_installed(self):
        done = run_pack("--version")
        self.assertEqual((done.returncode, done.stdout.split()[:1]), (0, ["accuard"]), done.stderr)
        self.assertFalse(list(SKILL.rglob("__pycache__")), "run.py must not write bytecode")

    def test_without_a_server_url_it_says_so_instead_of_trying_this_machine(self):
        env = {k: v for k, v in os.environ.items() if not k.startswith("ACCUARD_")}
        done = run_pack("status", env={**env, "ACCUARD_KEY": "ac_agt_x"})
        self.assertEqual(done.returncode, cli.EXIT_USAGE)
        self.assertIn("Set ACCUARD_URL", done.stderr)

    def test_every_command_in_skill_md_is_one_the_cli_accepts(self):
        named = re.findall(r"`((?:status|pending|logs|scan|send|wait)\b[^`]*)`", self.text)
        # A bare `send` or `wait` in the prose names a command; the ones to run carry arguments.
        commands = [c for c in named if c in ("status", "pending") or " " in c]
        self.assertGreaterEqual(len(commands), 6, commands)
        parser = cli.build_parser()
        for command in commands:
            argv = shlex.split(re.sub(r"<[^>]+>", "1", command))
            if "--to" in argv:
                argv[argv.index("--to") + 1] = "0x" + "11" * 20
            with self.subTest(command=command):
                parser.parse_args(argv)

    def test_the_exit_code_table_matches_the_cli(self):
        rows = dict(re.findall(r"^\s*\|\s*(\d)\s*\|\s*([^|]+?)\s*\|", self.text, re.M))
        codes = {cli.EXIT_OK: "SENT", cli.EXIT_USAGE: "accuard:", cli.EXIT_HELD: "NEEDS APPROVAL",
                 cli.EXIT_BLOCKED: "BLOCK", cli.EXIT_FAILED: "FAILED", cli.EXIT_UNKNOWN: "accuard:"}
        self.assertEqual(sorted(rows), sorted(str(code) for code in codes))
        for code, word in codes.items():
            self.assertTrue(rows[str(code)].startswith(word), (code, rows[str(code)]))

    def test_it_asks_for_the_secrets_it_reads(self):
        front = self.text.split("---")[1]
        self.assertRegex(front, r"requires:\n\s+- ACCUARD_URL\n\s+- ACCUARD_KEY\n")
        self.assertRegex(front, r"\bmode: write\b")  # Diel Cloud runs python only in write mode


if __name__ == "__main__":
    unittest.main()
