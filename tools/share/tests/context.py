"""Lets the tests import the package `source`, from wherever they are started."""
import sys
from pathlib import Path

SHARE = Path(__file__).resolve().parent.parent
FIXTURES = SHARE.parents[1] / "ios" / "Fixtures"
sys.path.insert(0, str(SHARE))
