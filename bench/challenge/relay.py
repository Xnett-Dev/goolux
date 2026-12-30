"""Loopback to the single authenticated measurement socket. Runs inside an offline network namespace."""
import select
import socket
import socketserver
import subprocess
import sys
import threading


class Relay(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with socket.socket(socket.AF_UNIX) as upstream:
                upstream.connect("/run/measure")
                peers = {upstream: self.request, self.request: upstream}
                while True:
                    ready, _, _ = select.select(list(peers), [], [], 130)
                    if not ready:
                        return
                    for source in ready:
                        buf = source.recv(65536)
                        if not buf:
                            return
                        peers[source].sendall(buf)
        except OSError:
            return


if __name__ == "__main__":
    with socketserver.ThreadingTCPServer(("127.0.0.1", 18181), Relay) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        sys.exit(subprocess.call(sys.argv[1:]))
