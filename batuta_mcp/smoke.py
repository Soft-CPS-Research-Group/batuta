"""Exercise the local MCP server against a running Batuta quickstart."""

import asyncio
import hashlib
import json
import secrets
import sys
import tempfile
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

from quickstart import ENV


async def call(session, name, arguments=None):
    response = await session.call_tool(name, arguments=arguments or {})
    if response.isError:
        raise RuntimeError(f"{name}: {response.content}")
    if response.structuredContent is None:
        raise RuntimeError(f"{name} returned no structured result")
    return response.structuredContent


async def exercise():
    settings = dict(
        line.split("=", 1) for line in ENV.read_text().splitlines() if "=" in line
    )
    worker_id = settings["BATUTA_WORKER_ID"]
    with tempfile.TemporaryDirectory(prefix="batuta-mcp-") as downloads:
        parameters = StdioServerParameters(
            command=sys.executable,
            args=["-m", "batuta_mcp.server"],
            cwd=ENV.parent,
            env={
                "BATUTA_URL": f"http://127.0.0.1:{settings['BATUTA_PORT']}",
                "BATUTA_TOKEN": settings["BATUTA_TOKEN"],
                "BATUTA_DOWNLOAD_DIR": downloads,
            },
        )
        async with stdio_client(parameters) as (read, write), ClientSession(read, write) as session:
            await session.initialize()
            assert "download_artifact" in {tool.name for tool in (await session.list_tools()).tools}

            async with asyncio.timeout(70):
                while not (await call(session, "list_hosts"))["hosts"].get(worker_id, {}).get("online"):
                    await asyncio.sleep(2)

            payload = {
                "namespace": "demo",
                "idempotency_key": "batuta-mcp-hello-" + secrets.token_hex(12),
                "job_name": "Hello Batuta from MCP",
                "config": {"message": "hello"},
                "image_tag": "1",
                "target_host": worker_id,
            }
            job_id = (await call(session, "submit_job", payload))["job_id"]
            assert (await call(session, "submit_job", payload))["job_id"] == job_id
            print(f"MCP submitted {job_id}; identical retry returned the same ID.", flush=True)

            job = {"job_id": job_id}
            async with asyncio.timeout(120):
                while True:
                    status = (await call(session, "job_status", job))["status"]
                    if status == "finished":
                        break
                    if status in {"failed", "canceled", "stopped"}:
                        raise AssertionError(f"{job_id} ended in status {status}")
                    await asyncio.sleep(1)

            await call(session, "job_progress", job)
            await call(session, "job_logs", job)
            await call(session, "job_result", job)
            artifact = next(
                item for item in (await call(session, "list_artifacts", job))["files"]
                if item["path"] == "results/hello.json"
            )
            bad_download = await session.call_tool(
                "download_artifact", arguments={**job, "artifact_path": "../hello.json"}
            )
            assert bad_download.isError
            download = await call(session, "download_artifact", {**job, "artifact_path": artifact["path"]})
            path = Path(download["downloaded_to"])
            assert path.is_relative_to(Path(downloads))
            contents = path.read_bytes()
            assert hashlib.sha256(contents).hexdigest() == artifact["sha256"]
            assert json.loads(contents) == {"hello": "Batuta", "job_id": job_id}
            print(f"MCP verified {artifact['path']} for finished job {job_id}.")


if __name__ == "__main__":
    asyncio.run(exercise())
