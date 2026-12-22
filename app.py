"""Run Isai on this computer. Only the browser can select and copy music files."""

import argparse
import json
import os
import sqlite3
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from isai.api import API
from isai.database import Store

WEB = Path(__file__).resolve().parent / "web"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
         ".woff2": "font/woff2", ".png": "image/png"}
STATIC = {"/" + p.relative_to(WEB).as_posix(): p for p in WEB.rglob("*")
          if p.is_file() and not p.is_symlink() and p.suffix in TYPES}
STATIC["/"] = WEB / "index.html"
MAX_BODY = 12 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, data, mime="application/json; charset=utf-8"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; "
                         "style-src 'self' 'unsafe-inline'; object-src 'none'; "
                         "frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(data)

    def valid_host(self):
        return self.headers.get("Host") == self.server.address

    def do_GET(self):
        if not self.valid_host():
            return self.reply(403, {"error": "Use the address printed in the terminal."})
        path = STATIC.get(urlsplit(self.path).path)
        if not path or not path.is_file():
            return self.reply(404, {"error": "File not found."})
        self.reply(200, path.read_bytes(), TYPES[path.suffix])

    def do_POST(self):
        if (not self.valid_host() or self.headers.get("Origin") != self.server.origin
                or self.headers.get_content_type() != "application/json"):
            return self.reply(403, {"error": "Open Isai from the local launcher."})
        if not self.path.startswith("/api/"):
            return self.reply(404, {"error": "Unknown route."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                return self.reply(413, {"error": "Invalid request size."})
            request = json.loads(self.rfile.read(length))
            result = self.server.api.handle(self.path[5:], request)
            self.reply(200, result)
        except (ValueError, RecursionError) as error:
            self.reply(400, {"error": str(error)})
        except sqlite3.Error:
            self.reply(500, {"error": "Cannot access Isai's local database. Check free space and permissions."})


def build_server(port, database):
    api = API(Store(database))
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.address = f"127.0.0.1:{server.server_port}"
    server.origin = f"http://{server.address}"
    server.api = api
    return server


def main():
    parser = argparse.ArgumentParser(description="Isai Tamil music organizer")
    parser.add_argument("--port", type=int, default=0, help="Local port, default is automatic")
    parser.add_argument("--no-browser", action="store_true", help="Only print the address")
    args = parser.parse_args()
    base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share")
    database = base / "Isai" / "library.sqlite3"
    with build_server(args.port, database) as server:
        print(f"\n  Isai | Tamil music organizer\n  Open in Edge or Chrome: {server.origin}/")
        print(f"  Data: {database}\n  Keep this window open. Press Ctrl+C to stop.\n", flush=True)
        if not args.no_browser:
            threading.Timer(0.35, webbrowser.open, [server.origin + "/"]).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\n  Isai stopped.")


if __name__ == "__main__":
    if sys.version_info < (3, 10):
        raise SystemExit("Please use Python 3.10 or newer.")
    main()
