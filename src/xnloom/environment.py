"""Read the new names first. Never duplicate secrets into the process environment."""
import os


def setting(name: str, default: str | None = None) -> str | None:
    return os.environ.get(f"GOOLUX_{name}", os.environ.get(f"XNLOOM_{name}", default))
