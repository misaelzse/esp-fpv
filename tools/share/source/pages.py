"""The files of a web page, with the texts filled in for each language."""
from pathlib import Path
from typing import NamedTuple

from . import texts

KINDS = {".html": "text/html", ".css": "text/css", ".mjs": "text/javascript"}


class File(NamedTuple):
    kind: str
    body: bytes


class Pages:
    """The folder `name` has one HTML file of the same name, which is served as "". Its texts are in the part `name`
    of the language files."""

    def __init__(self, name):
        folder = Path(__file__).resolve().parent.parent / name
        self._files = {path.name: File(KINDS[path.suffix], path.read_bytes())
                       for path in folder.iterdir() if path.suffix in KINDS and path.suffix != ".html"}
        template = (folder / f"{name}.html").read_text(encoding="utf-8")
        self._html = {language: File(KINDS[".html"], texts.fill(template, {"language": language, **texts.load(language)[name]}).encode())
                      for language in texts.LANGUAGES}

    def get(self, name, accepted):
        return self._files.get(name) if name else self._html[texts.of_browser(accepted)]
