#!/usr/bin/env python3
"""Local development server for takesatoTextbookDigital.

Serves static files from site/ AND proxies /api/tts?q=... to Google Translate TTS
with in-memory caching and HTTP Range (206 Partial Content) support, matching the
production Cloud Run Nginx configuration so iPhone Silent Mode, iPhone 11, and
LINE in-app browser audio work identically locally.
"""

from collections import OrderedDict
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse
import os
import re
import sys
import threading
import urllib.request

ROOT_DIR = Path(__file__).resolve().parent.parent
SITE_DIR = ROOT_DIR / "site"
TTS_CACHE_MAX = 500
TTS_CACHE: OrderedDict[str, bytes] = OrderedDict()
TTS_CACHE_LOCK = threading.Lock()

USER_AGENT = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
)


def fetch_tts_mp3(text: str) -> bytes:
    with TTS_CACHE_LOCK:
        cached = TTS_CACHE.get(text)
        if cached is not None:
            TTS_CACHE.move_to_end(text)
            return cached

    url = (
        "https://translate.googleapis.com/translate_tts"
        "?ie=UTF-8&client=tw-ob&tl=ja&q=" + quote(text, safe="")
    )
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Referer": ""})
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = resp.read()

    with TTS_CACHE_LOCK:
        TTS_CACHE[text] = data
        if len(TTS_CACHE) > TTS_CACHE_MAX:
            TTS_CACHE.popitem(last=False)
    return data


class TextbookHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE_DIR), **kwargs)

    def _handle_tts(self, head_only: bool = False):
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)
        q = (params.get("q") or [""])[0].strip()
        if not q:
            self.send_error(400, "Missing q parameter")
            return
        if len(q) > 220:
            q = q[:220]

        try:
            data = fetch_tts_mp3(q)
        except Exception as exc:
            self.send_error(502, f"TTS upstream error: {exc}")
            return

        total = len(data)
        range_header = self.headers.get("Range")
        if range_header:
            m = re.match(r"bytes=(\d*)-(\d*)", range_header.strip())
            if m:
                start_s, end_s = m.groups()
                if start_s == "" and end_s != "":
                    suffix = int(end_s)
                    start = max(0, total - suffix)
                    end = total - 1
                else:
                    start = int(start_s) if start_s else 0
                    end = int(end_s) if end_s else total - 1
                end = min(end, total - 1)
                if start > end or start >= total:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{total}")
                    self.end_headers()
                    return
                chunk = data[start : end + 1]
                self.send_response(206)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{total}")
                self.send_header("Content-Length", str(len(chunk)))
                self.send_header("Cache-Control", "public, max-age=2592000")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                if not head_only:
                    self.wfile.write(chunk)
                return

        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(total))
        self.send_header("Cache-Control", "public, max-age=2592000")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        if not head_only:
            self.wfile.write(data)

    def do_GET(self):
        if urlparse(self.path).path == "/api/tts":
            self._handle_tts(head_only=False)
            return
        super().do_GET()

    def do_HEAD(self):
        if urlparse(self.path).path == "/api/tts":
            self._handle_tts(head_only=True)
            return
        super().do_HEAD()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), TextbookHandler)
    print(f"Serving {SITE_DIR} + /api/tts on http://localhost:{port}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
