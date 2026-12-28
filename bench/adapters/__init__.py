"""One adapter per harness."""
from bench.adapters.aider import Aider
from bench.adapters.codex import Codex
from bench.adapters.opencode import Opencode
from bench.adapters.pibolt import PiBolt
from bench.adapters.goolux import Goolux, GooluxB, GooluxSession, GooluxSessionB

ADAPTERS = {a.name: a for a in (Goolux, Aider, Opencode, Codex)}
# Optional clients are always selected explicitly.
EXTRA = {a.name: a for a in (GooluxB, GooluxSession, GooluxSessionB, PiBolt)}
