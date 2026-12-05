"""Write a deterministic result to the attempt's shared data directory."""

import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--config", type=Path, required=True)
parser.add_argument("--job_id", required=True)
parser.add_argument("--base-dir", type=Path, default=Path("/data"))
args = parser.parse_args()
args.config.read_bytes()
output = args.base_dir / "jobs" / args.job_id / "results"
output.mkdir(parents=True, exist_ok=True)
(output / "hello.json").write_text(json.dumps({"hello": "Batuta", "job_id": args.job_id}))
print("Hello from Batuta", flush=True)
