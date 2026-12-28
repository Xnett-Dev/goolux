"""Transient task feedback on the interactive terminal. Never draw into an answer or a pipe."""
from __future__ import annotations

import contextlib
import json
import os
import sys
import threading
from collections.abc import Iterable, Iterator
from functools import cache
from pathlib import Path

from xnloom import config
from xnloom.environment import setting


def interactive() -> bool:
    return (not os.getenv("CI") and os.getenv("TERM") != "dumb" and not setting("QUIET")
            and all(stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)))


@cache
def _assets():
    folder = Path(__file__).parent
    return (json.loads((folder.parent / "loomi.json").read_text(encoding="utf-8")),
            json.loads((folder / "frames.json").read_text(encoding="utf-8")))


def _terminal():
    try:
        return os.get_terminal_size(sys.stderr.fileno())
    except (OSError, ValueError):
        return 0, 0


def _rows(art, index, ascii_only, colour):
    """The same cell foregrounds and backgrounds as the full terminal app."""
    frame = art["frames"][index]
    if not colour:
        return frame["ascii" if ascii_only else "mono"]

    def ink(key, code):
        if key == ".":
            return ""
        rgb = bytes.fromhex(art["palette"][key][1:])
        return f"\033[{code};2;{rgb[0]};{rgb[1]};{rgb[2]}m"

    chars = frame["ascii" if ascii_only else "unicode"]
    foreground = frame["ascii_fg" if ascii_only else "fg"]
    background = ["." * len(row) for row in chars] if ascii_only else frame["bg"]
    return ["".join(ink(f, 38) + ink(b, 48) + c + "\033[0m" for c, f, b in zip(row, fg, bg))
            for row, fg, bg in zip(chars, foreground, background)]


class _Display:
    """One clock while the main thread waits for events. Only the main thread writes persistent output."""

    def __init__(self, settings, size):
        self.spec, frames = _assets()
        self.frames = frames[size]
        charset = settings.get("charset")
        self.ascii = (charset == "ascii" or (sys.stderr.encoding or "").lower().replace("-", "") != "utf8"
                      or (charset != "unicode" and os.getenv("LC_ALL", os.getenv("LC_CTYPE", os.getenv("LANG"))) in ("C", "POSIX")))
        self.colour = not os.getenv("NO_COLOR") and setting("COLOR") not in ("none", "off", "0")
        reduced = settings["reduce_motion"]
        self.motion = (settings["mode"] == "animated" and settings["animations"] and
                       (reduced == "off" or (reduced == "system" and setting("REDUCE_MOTION") in (None, "", "0"))))
        self.speed = {"subtle": 0.75, "lively": 1.25}.get(settings["intensity"], 1)
        self.messages = settings["loom_messages"]
        self.changed = threading.Condition()
        self.closed = False
        self.height = 0
        self.current = None
        self.worker = threading.Thread(target=self._animate, daemon=True)

    def clear(self):
        with self.changed:
            self.current = None
            self.changed.notify()
            if self.height:
                with contextlib.suppress(OSError):
                    self._write([""] * self.height)
                self.height = 0

    def close(self):
        with self.changed:
            self.closed = True
            self.clear()
        if self.worker.ident is not None:
            self.worker.join()

    def _write(self, rows):
        # Work on fresh lines only. Leave the cursor visible and at the beginning of the first row.
        up = f"\033[{len(rows) - 1}A" if len(rows) > 1 else ""
        sys.stderr.write("\r" + "\r\n".join("\033[2K" + row for row in rows) + "\r" + up)
        sys.stderr.flush()

    def _animate(self):
        # One clock per interactive task. Sleep through streamed text and all input prompts.
        with self.changed:
            while not self.closed:
                if self.current is None:
                    self.changed.wait()
                    continue
                pair = self.current
                state = self.spec["states"][pair[0]]
                art = self.frames[state["visual"]]
                message = (pair[1] if len(pair) > 1 else state["message"]) if self.messages else ""
                index, delay = 0, 0.15  # brief responses need no temporary output
                while not self.changed.wait(delay):
                    columns, lines = _terminal()
                    width = art["ascii_width" if self.ascii else "width"]
                    rows = _rows(art, index, self.ascii, self.colour)
                    if columns < width + len(message) + 6 or lines < len(rows) + 2:
                        self.changed.wait()
                        break
                    shift = int(not self.ascii and art["visual"] == "working" and index % 2)
                    rows = [" " * (1 + shift) + row + " " * (3 - shift) for row in rows]
                    rows[len(rows) // 2] += message
                    try:
                        self._write(rows)
                    except OSError:   # the terminal went away
                        return
                    self.height = len(rows)
                    if not self.motion or len(art["frames"]) == 1:
                        self.changed.wait()
                        break
                    delay = art["frames"][index]["ms"] / 1000 / self.speed
                    index = (index + 1) % len(art["frames"])

    def show(self, pair):
        if not pair or pair == self.current:
            return
        with self.changed:
            self.current = pair
            self.changed.notify()
            if self.worker.ident is None:
                self.worker.start()


def with_activity(events: Iterable[dict], as_json: bool) -> Iterator[dict]:
    """Yield the original events in order. An approval prompt or streamed answer owns the whole terminal."""
    if as_json or not interactive():
        yield from events
        return
    columns, lines = _terminal()
    if columns < 38 or lines < 6:
        yield from events
        return
    spec, _ = _assets()
    given = setting("LOOMI")
    try:
        options = json.loads(given) if given is not None else config.load().loomi
    except (ValueError, OSError):
        options = {}
    settings = spec["settings"] | (options if isinstance(options, dict) and not config.loomi_problem(options) else {})
    if settings["mode"] == "minimal" or not settings["show"] or not settings["thinking"]:
        yield from events
        return
    display = _Display(settings, "micro" if settings["size"] == "small" or columns < 50 or lines < 10 else "compact")
    streaming = failed = False
    try:
        for event in events:
            kind, data = event["type"], event["data"]
            if kind == "delta" and data["kind"] == "text":
                streaming = True
            elif kind in ("tool_started", "discard", "retry", "routed", "queued"):
                streaming = False
            if streaming or kind in ("finished", "approval", "routed", "tool_started", "tool_finished", "discard", "retry", "queued"):
                display.clear()
            yield event
            if streaming or kind in ("approval", "finished"):
                continue
            if "." in kind or (kind == "status" and not data.get("text")):
                continue
            pair = spec["events"].get(kind)
            if kind == "tool_started":
                pair = spec["rules"]["tests"] if data.get("check") == "tests" else spec["tools"].get(data["tool"], spec["rules"]["tool"])
            elif kind == "tool_finished":
                failed = failed or data["status"] == "failed"
            elif kind == "model_call" and failed:
                pair, failed = spec["rules"]["after_failure"], False
            elif kind == "queued":
                pair = spec["sessions"]["queued"]
            display.show(pair)
    finally:
        display.close()
