"""Prepare and verify the Batuta quickstart using only the Python standard library."""

import argparse
import hashlib
import json
import os
import secrets
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".env"
LOCAL = ROOT / ".local"


def init(port):
    installations = "batuta-" + secrets.token_hex(5)
    token = secrets.token_urlsafe(32)
    private = {
        "demo": {
            "token_sha256": hashlib.sha256(token.encode()).hexdigest(),
            "namespaces": ["demo"],
        }
    }
    os.umask(0o077)
    LOCAL.mkdir(exist_ok=True)
    (LOCAL / "data").mkdir(exist_ok=True)
    with ENV.open("x") as env:
        env.write(
            f"COMPOSE_PROJECT_NAME={installations}\n"
            f"BATUTA_WORKER_ID={installations}-cpu\n"
            f"BATUTA_DATA_DIR='{LOCAL / 'data'}'\n"
            f"BATUTA_PORT={port}\n"
            f"BATUTA_DB_PASSWORD={secrets.token_urlsafe(24)}\n"
            f"BATUTA_TOKEN={token}\n"
            + (ROOT / "versions.env").read_text()
        )
    (LOCAL / "clients.json").write_text(json.dumps(private))
    print("Created private settings in .env and .local/.")


def exercise():
    settings = dict(line.split("=", 1) for line in ENV.read_text().splitlines() if "=" in line)
    base = f"http://127.0.0.1:{settings['BATUTA_PORT']}/api/execution/v1"
    headers = {"Authorization": f"Bearer {settings['BATUTA_TOKEN']}"}

    def request(path, data=None, *, decode=True):
        body = json.dumps(data).encode() if data is not None else None
        call = Request(base + path, data=body, headers={**headers, "Content-Type": "application/json"})
        with urlopen(call, timeout=10) as response:
            return json.load(response) if decode else response.read()

    worker = settings["BATUTA_WORKER_ID"]
    deadline = time.monotonic() + 70
    while not request("/hosts")["hosts"].get(worker, {}).get("online"):
        if time.monotonic() > deadline:
            raise RuntimeError("The Worker Agent did not register")
        time.sleep(2)

    payload = {
        "namespace": "demo", "idempotency_key": "batuta-hello-" + secrets.token_hex(12),
        "config": {"message": "hello"}, "target_host": worker, "image_tag": "1",
        "job_name": "Hello Batuta",
    }
    job = request("/jobs", payload)["job_id"]
    assert request("/jobs", payload)["job_id"] == job
    print(f"Submitted {job}. An identical request returned the same ID.", flush=True)

    deadline = time.monotonic() + 120
    while True:
        status = request(f"/status/{job}")["status"]
        if status == "finished":
            break
        if status in {"failed", "canceled", "stopped"} or time.monotonic() > deadline:
            raise RuntimeError(f"Job {job} ended the check in status {status}")
        time.sleep(2)

    raw = request(f"/artifacts/{job}/results/hello.json", decode=False)
    assert json.loads(raw) == {"hello": "Batuta", "job_id": job}
    assert "results/hello.json" in json.dumps(request(f"/artifacts/{job}"))
    print(f"Job finished. Downloaded results/hello.json for {job}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["init", "verify"])
    parser.add_argument("--port", type=int, default=18011)
    args = parser.parse_args()
    if args.command == "init":
        init(args.port)
    else:
        exercise()
