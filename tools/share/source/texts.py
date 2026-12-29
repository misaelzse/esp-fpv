"""The texts that a person reads, from the language files."""
import json
import locale
import os
import re
from html import escape
from pathlib import Path

FOLDER = Path(__file__).resolve().parent.parent / "languages"
USUAL = "en"
LANGUAGES = ("en", "es")
PLACE = re.compile(r"\{\{(\w+)\}\}")


def load(language):
    return json.loads((FOLDER / f"{language}.json").read_text(encoding="utf-8"))


def of_browser(header):
    """The first language of an Accept-Language header that has a file."""
    for part in header.split(","):
        code = part.split(";")[0].strip()[:2].lower()
        if code in LANGUAGES:
            return code
    return USUAL


def of_computer():
    names = [os.environ.get(name) for name in ("LC_ALL", "LC_MESSAGES", "LANG")]
    name = next((name for name in names if name), None) or locale.getlocale()[0] or ""
    # Windows says "Spanish_Argentina", the others "es_AR".
    return "es" if name.lower().startswith(("es", "spanish")) else USUAL


def fill(template, texts):
    """Puts each text at its {{name}}. A name without a text is an error."""
    return PLACE.sub(lambda place: escape(str(texts[place[1]])), template)
