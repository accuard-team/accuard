"""Set up and run the Accuard server from Python: what ``accuard init`` and ``accuard up`` use.

The server is the Node program in the Accuard repository (``apps/api``). This module only finds
it and starts it; the rules, the signing and the key handling stay in one place.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional

from .client import AccuardError

MIN_NODE = 24


def default_dir(network: str) -> Path:
    return Path.home() / ".accuard" / network


def find_server() -> Path:
    """The ``apps/api`` folder: $ACCUARD_SERVER_DIR, or the repository this package sits in."""
    named = os.environ.get("ACCUARD_SERVER_DIR")
    candidates = [Path(named).expanduser()] if named else [
        parent / "apps" / "api" for parent in Path(__file__).resolve().parents]
    for folder in candidates:
        for choice in (folder, folder / "apps" / "api"):
            if (choice / "src" / "main.ts").is_file() and (choice / "src" / "init.ts").is_file():
                return choice
    raise AccuardError(
        "Could not find the Accuard server. Set ACCUARD_SERVER_DIR to your copy of the Accuard "
        "repository (after `pnpm install` there).")


def _node() -> str:
    node = shutil.which("node")
    if not node:
        raise AccuardError(f"The Accuard server needs Node {MIN_NODE} or newer: https://nodejs.org")
    version = subprocess.run([node, "--version"], capture_output=True, text=True,
                             check=False).stdout.strip()
    try:
        major = int(version.lstrip("v").split(".")[0])
    except ValueError:
        major = 0
    if major < MIN_NODE:
        raise AccuardError(f"The Accuard server needs Node {MIN_NODE} or newer; this is {version}.")
    return node


def _has_anvil() -> bool:
    return bool(os.environ.get("ANVIL_PATH") or shutil.which("anvil")
                or (Path.home() / ".foundry/bin/anvil").exists())


def init(folder: Path, network: str, *, allow: Optional[List[str]] = None,
         port: Optional[int] = None, rpc_url: Optional[str] = None) -> Dict[str, Any]:
    """Create a wallet, policy, keys and config in ``folder``. Never overwrites anything."""
    command = [_node(), str(find_server() / "src" / "init.ts"),
               "--dir", str(folder.expanduser().absolute()), "--network", network]
    for address in allow or []:
        command += ["--allow", address]
    if port is not None:
        command += ["--port", str(port)]
    if rpc_url:
        command += ["--rpc-url", rpc_url]
    done = subprocess.run(command, capture_output=True, text=True, check=False)
    if done.returncode:
        raise AccuardError(done.stderr.strip() or "Setup failed.")
    return json.loads(done.stdout)


def up(folder: Path) -> int:
    """Run the server in the foreground until Ctrl-C."""
    folder = folder.expanduser().absolute()
    config, wallet = folder / "config.json", folder / "wallet.env"
    if not config.is_file() or not wallet.is_file():
        raise AccuardError(f"No agent in {folder}. Run `accuard init` first.")
    if os.name == "posix" and wallet.stat().st_mode & 0o077:
        raise AccuardError(f"Other users can read {wallet}. Run: chmod 600 '{wallet}'")
    if not _has_anvil():
        raise AccuardError("Simulation needs Foundry's anvil: https://getfoundry.sh")
    env = dict(os.environ)
    for line in wallet.read_text(encoding="utf-8").splitlines():
        name, eq, value = line.strip().partition("=")
        if eq and not name.startswith("#"):
            env[name] = value
    # The server needs none of the client's keys.
    env.pop("ACCUARD_KEY", None)
    env.pop("ACCUARD_OWNER_KEY", None)
    command = [_node(), str(find_server() / "src" / "main.ts"), str(config)]
    if os.name == "posix":
        os.execvpe(command[0], command, env)
    return subprocess.call(command, env=env)
