"""Write a deterministic result to the attempt's shared data directory."""

import argparse
import json
import time
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--config", type=Path, required=True)
parser.add_argument("--job_id", required=True)
parser.add_argument("--base-dir", type=Path, default=Path("/data"))
args = parser.parse_args()
args.config.read_bytes()
job_dir = args.base_dir / "jobs" / args.job_id
progress = job_dir / "progress" / "progress.json"
progress.parent.mkdir(parents=True, exist_ok=True)


def report(percent, message):
    pending = progress.with_suffix(".tmp")
    pending.write_text(json.dumps({"progress_percent": percent, "message": message}))
    pending.replace(progress)


report(25, "Preparing the greeting.")
print("Preparing the Batuta greeting", flush=True)
time.sleep(10)  # Keep the running state visible in the quickstart console.
output = job_dir / "results"
output.mkdir(parents=True, exist_ok=True)
(output / "hello.json").write_text(json.dumps({"hello": "Batuta", "job_id": args.job_id}))
report(100, "Greeting written.")
print("Hello from Batuta", flush=True)
