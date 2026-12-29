#!/usr/bin/env python3
"""Runs every test of this folder. No board, no network. The browser part needs Node and Playwright: see README.md."""
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
NOT_TRIED = 3           # the answer of a test that lacks what it needs


def main():
    commands = {"program": [sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests"]}
    node = shutil.which("node")
    if node:
        commands["page"] = [node, "--test", "tests/page.test.mjs", "tests/shared-reader.test.mjs"]
        commands["browser"] = [node, "tests/browser.mjs"]
    results = {name: subprocess.run(command, cwd=HERE, check=False).returncode for name, command in commands.items()}
    print()
    for name in ("program", "page", "browser"):
        result = results.get(name, NOT_TRIED)
        print(f"{name:8} {'passes' if result == 0 else 'not tried' if result == NOT_TRIED else 'FAILS'}")
    return any(result not in (0, NOT_TRIED) for result in results.values())


if __name__ == "__main__":
    sys.exit(main())
