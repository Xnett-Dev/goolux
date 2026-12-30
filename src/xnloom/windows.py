"""Windows desktop data protection. No secrets in command arguments or registry settings."""
from __future__ import annotations

import base64
import ctypes
import hashlib
import threading
from pathlib import Path

PREFIX = "DPAPI1:"


class _Blob(ctypes.Structure):
    _fields_ = [("length", ctypes.c_uint32), ("data", ctypes.c_void_p)]


def _crypt(data: bytes, *, decrypt: bool) -> bytes:
    # Current user's DPAPI key and no interactive prompts, including during startup.
    buf = ctypes.create_string_buffer(data)
    source = _Blob(len(data), ctypes.addressof(buf))
    result = _Blob()
    crypt = ctypes.WinDLL("crypt32", use_last_error=True)
    fn = crypt.CryptUnprotectData if decrypt else crypt.CryptProtectData
    fn.argtypes = [ctypes.POINTER(_Blob)] + [ctypes.c_void_p] * 4 + [ctypes.c_uint32, ctypes.POINTER(_Blob)]
    if not fn(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(result.data, result.length)
    finally:
        free = ctypes.WinDLL("kernel32").LocalFree
        free.argtypes = [ctypes.c_void_p]
        free.restype = ctypes.c_void_p
        free(result.data)


def seal(text: str) -> str:
    return PREFIX + base64.b64encode(_crypt(text.encode(), decrypt=False)).decode("ascii")


def unseal(text: str) -> str:
    if not text.startswith(PREFIX):
        raise ValueError("Missing Windows data protection header")
    return _crypt(base64.b64decode(text[len(PREFIX):], validate=True), decrypt=True).decode()


def stop_file(folder: Path, token: str) -> Path:
    return folder / ("stop-" + hashlib.sha256(token.encode()).hexdigest())


def watch_stop(folder: Path, token: str, server) -> threading.Event:
    """Let Uvicorn drain. Sending SIGTERM on Windows terminates the process immediately."""
    path = stop_file(folder, token)
    done = threading.Event()

    def watch():
        while not done.wait(0.25):
            if path.is_file():
                path.unlink()
                server.should_exit = True
                return

    threading.Thread(target=watch, daemon=True, name="shutdown").start()
    return done
