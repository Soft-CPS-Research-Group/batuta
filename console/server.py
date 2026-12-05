"""Loopback console gateway for the Batuta Execution API."""

import json
import os
import re
import shutil
from functools import partial
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, unquote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

STATIC = Path(__file__).with_name("static")
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/batuta-logo-maestro.png": ("batuta-logo-maestro.png", "image/png"),
}
JOB_ROUTE = re.compile(
    r"/api/(status|progress|logs-chunk|artifacts)/"
    r"([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(/.*)?"
)
HOST = re.compile(r"(?:127\.0\.0\.1|localhost)(?::[0-9]{1,5})?", re.IGNORECASE)
MAX_SUBMISSION = 1024 * 1024
SUBMISSION_FIELDS = {"job_name", "config", "image_tag", "target_host", "target_worker_profile",
                     "idempotency_key", "inputs"}


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(ProxyHandler({}), NoRedirects())


class ClientError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def artifact_segments(suffix):
    try:
        parts = [unquote(segment, errors="strict") for segment in suffix[1:].split("/")]
    except UnicodeError as error:
        raise ClientError(400, "Invalid artifact path.") from error
    if any(part in {"", ".", ".."} or any(char in part for char in "/\\\0") for part in parts):
        raise ClientError(400, "Invalid artifact path.")
    return parts


class Handler(BaseHTTPRequestHandler):
    def __init__(self, *args, execution_url, token, namespace, worker):
        self.execution_url = execution_url
        self.token = token
        self.namespace = namespace
        self.worker = worker
        super().__init__(*args)

    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def reply(self, body, content_type, status=200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def json_reply(self, payload, status=200):
        self.reply(json.dumps(payload).encode(), "application/json", status)

    def serve(self, operation):
        try:
            self.host = self.headers.get("Host", "")
            if not HOST.fullmatch(self.host) or len(self.headers.get_all("Host", [])) != 1:
                raise ClientError(403, "Use a loopback address to open the console.")
            self.route = urlsplit(self.path)
            if self.route.scheme or self.route.netloc or self.route.query or self.route.fragment:
                raise ClientError(400, "Invalid console URL.")
            operation()
        except ClientError as error:
            self.json_reply({"detail": str(error)}, error.status)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        self.serve(self.get)

    def do_POST(self):
        self.serve(self.submit)

    def get(self):
        path = self.route.path
        if path in ASSETS:
            name, content_type = ASSETS[path]
            self.reply((STATIC / name).read_bytes(), content_type)
            return
        if path == "/health":
            self.json_reply({"status": "ok"})
            return
        if path == "/api/settings":
            self.json_reply({"namespace": self.namespace, "hello_worker": self.worker})
            return
        if path == "/api/jobs":
            query = urlencode({"workspace_id": self.namespace})
            self.execution(f"/jobs?{query}")
            return
        if path in {"/api/queue", "/api/hosts"}:
            self.execution(path.removeprefix("/api"))
            return
        match = JOB_ROUTE.fullmatch(path)
        if match:
            route, job_id, suffix = match.groups()
            upstream = f"/{route}/{job_id}"
            if suffix is None:
                if route == "logs-chunk":
                    upstream += "?tail_lines=200&max_bytes=65536"
                self.execution(upstream)
                return
            if route == "artifacts":
                parts = artifact_segments(suffix)
                relative = "/".join(quote(part, safe="") for part in parts)
                self.execution(f"{upstream}/{relative}", filename=parts[-1])
                return
        raise ClientError(404, "Console route not found.")

    def submit(self):
        if self.route.path != "/api/jobs":
            raise ClientError(404, "Console route not found.")
        if self.headers.get("Origin") != f"http://{self.host}":
            raise ClientError(403, "Submit jobs from the console page.")
        if self.headers.get_content_type() != "application/json" or self.headers.get("Transfer-Encoding"):
            raise ClientError(415, "Send a JSON request with a content length.")
        length = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]{1,10}", length):
            raise ClientError(400, "Invalid content length.")
        if int(length) > MAX_SUBMISSION:
            raise ClientError(413, "Job configuration exceeds the 1 MiB request limit.")
        try:
            payload = json.loads(self.rfile.read(int(length)))
        except (ValueError, RecursionError, TimeoutError) as error:
            raise ClientError(400, "Invalid job submission JSON.") from error
        if not isinstance(payload, dict) or payload.keys() - SUBMISSION_FIELDS:
            raise ClientError(400, "Invalid job submission fields.")
        if not isinstance(payload.get("config"), dict):
            raise ClientError(400, "The configuration must be a JSON object.")
        if payload.get("target_host") and payload.get("target_worker_profile"):
            raise ClientError(400, "Choose a worker or a worker profile.")
        payload["namespace"] = self.namespace
        self.execution("/jobs", json.dumps(payload).encode())

    def execution(self, path, body=None, *, filename=None):
        request = Request(self.execution_url + path, data=body, headers={
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        })
        try:
            response = OPENER.open(request, timeout=15)
        except HTTPError as error:
            with error:
                if 400 <= error.code < 500:
                    try:
                        detail = json.loads(error.read(65536)).get("detail")
                    except (ValueError, AttributeError):
                        detail = None
                    if isinstance(detail, list):
                        detail = "; ".join(item["msg"] for item in detail
                                           if isinstance(item, dict) and isinstance(item.get("msg"), str))
                    message = detail if isinstance(detail, str) and detail else "Execution API rejected the request."
                    raise ClientError(error.code, message.replace(self.token, "[redacted]")[:500]) from error
            raise ClientError(502, "Execution API could not complete the request.") from error
        except (URLError, TimeoutError) as error:
            raise ClientError(502, "Execution API is unavailable.") from error

        with response:
            if filename is None:
                try:
                    data = response.read()
                except OSError as error:
                    raise ClientError(502, "Execution API response was interrupted.") from error
                self.reply(data, "application/json", response.status)
                return

            self.send_response(response.status)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(filename, safe='')}")
            length = response.headers.get("Content-Length", "")
            if length.isascii() and length.isdecimal():
                self.send_header("Content-Length", length)
            self.end_headers()
            shutil.copyfileobj(response, self.wfile, length=64 * 1024)


def main():
    token = os.environ.get("BATUTA_TOKEN")
    if not token:
        raise SystemExit("Set BATUTA_TOKEN on the console server. Run quickstart.py init for local credentials.")
    handler = partial(
        Handler,
        execution_url=os.environ["EXECUTION_URL"].rstrip("/") + "/api/execution/v1",
        token=token,
        namespace=os.environ.get("EXECUTION_NAMESPACE", "demo"),
        worker=os.environ.get("BATUTA_WORKER_ID", ""),
    )
    with ThreadingHTTPServer(("0.0.0.0", 8080), handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
