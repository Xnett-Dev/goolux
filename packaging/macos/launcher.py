"""Frozen CLI. Check the local server version before handing its address to the window."""
import json
import multiprocessing
import os
import sys


def desktop():
    from xnloom.server import local

    print(json.dumps(local.desktop_server()))


if __name__ == "__main__":
    multiprocessing.freeze_support()
    os.umask(0o077)
    if sys.argv[1:] == ["serve", "--background"] and not sys.stdout.isatty():
        desktop()
    else:
        from xnloom.cli.launch import main
        raise SystemExit(main())
