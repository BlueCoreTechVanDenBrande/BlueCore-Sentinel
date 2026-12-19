"""Loopback-only manual provider refresh requests."""

import json

from functools import partial
from http.server import SimpleHTTPRequestHandler
from threading import Lock
from time import monotonic

# CONFIGURATION

REFRESH_COOLDOWN = 30


def guarded(callback):

    if callback is None:
        return None

    lock = Lock()
    last_attempt = float("-inf")

    def run():

        nonlocal last_attempt

        if not lock.acquire(blocking=False):
            return "busy"

        try:

            if monotonic() - last_attempt < REFRESH_COOLDOWN:
                return "cooldown"

            last_attempt = monotonic()

            try:

                result = callback()

                if result == 0:
                    return "ok"

                if result is None:
                    return "completed"

                return "failed"

            except Exception:

                return "failed"

        finally:

            lock.release()

    return run


def make_refresh_handler(root, radar_update, activity_update):

    radar = guarded(radar_update)
    activity = guarded(activity_update)

    actions = {
        "/api/refresh/radar": radar,
        "/api/refresh/activity": activity
    }

    class RefreshHandler(SimpleHTTPRequestHandler):

        def reply_json(self, code, state):

            payload = json.dumps({
                "state": state
            }).encode("utf-8")

            self.send_response(code)

            self.send_header(
                "Content-Type",
                "application/json"
            )

            self.send_header(
                "Cache-Control",
                "no-store"
            )

            self.send_header(
                "Content-Length",
                str(len(payload))
            )

            self.end_headers()
            self.wfile.write(payload)

        def do_POST(self):

            port = self.server.server_port

            allowed_hosts = {
                f"127.0.0.1:{port}",
                f"localhost:{port}"
            }

            host = self.headers.get("Host", "")
            origin = self.headers.get("Origin", "")

            if (
                self.client_address[0] != "127.0.0.1"
                or host not in allowed_hosts
                or origin != "http://" + host
                or self.headers.get(
                    "X-Sentinel-Refresh"
                ) != "1"
                or self.headers.get(
                    "Content-Length", "0"
                ) != "0"
            ):

                self.reply_json(403, "forbidden")
                return

            if self.path not in actions:

                self.reply_json(404, "unknown")
                return

            callback = actions[self.path]

            if callback is None:

                self.reply_json(503, "unavailable")
                return

            state = callback()

            self.reply_json(
                200 if state != "failed" else 502,
                state
            )

    handler = partial(
        RefreshHandler,
        directory=str(root)
    )

    return handler, radar, activity
