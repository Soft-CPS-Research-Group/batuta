"""Local MCP server for the Batuta Execution API."""

import os
from pathlib import Path, PurePosixPath
from tempfile import NamedTemporaryFile
from typing import Annotated, Any
from urllib.parse import quote
from uuid import UUID

import httpx
from mcp.server.fastmcp import FastMCP
from pydantic import Field

from quickstart import ENV

mcp = FastMCP(
    "Batuta",
    instructions=(
        "Use list_hosts and list_job_images to select an eligible worker and a "
        "published job image. Submit only when requested. A retry of the same "
        "submission must reuse the idempotency key and payload. Keep the job ID "
        "to check status, read logs and collect the artifacts the job produced."
    ),
)

LOOPBACK = {"localhost", "127.0.0.1", "::1"}


def client() -> httpx.Client:
    settings = {}
    if ENV.is_file():
        for line in ENV.read_text().splitlines():
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                settings[key] = value

    quickstart_origin = httpx.URL(f"http://127.0.0.1:{settings.get('BATUTA_PORT', '18011')}")
    origin = httpx.URL(os.environ.get("BATUTA_URL") or str(quickstart_origin))
    if (
        not origin.host
        or origin.userinfo
        or origin.path != "/"
        or origin.query
        or origin.fragment
        or not (
            origin.scheme == "https"
            or (origin.scheme == "http" and origin.host in LOOPBACK)
        )
    ):
        raise ValueError("BATUTA_URL must be an HTTPS origin or a loopback HTTP origin.")

    token = os.environ.get("BATUTA_TOKEN")
    if not token and origin == quickstart_origin:
        token = settings.get("BATUTA_TOKEN")
    if not token:
        raise ValueError("Run quickstart.py init or supply BATUTA_TOKEN to the MCP process.")
    return httpx.Client(
        base_url=str(origin).rstrip("/") + "/api/execution/v1/",
        headers={"Authorization": f"Bearer {token}"},
        timeout=30,
        trust_env=False,
    )


def request(method: str, path: str, **kwargs: Any) -> Any:
    with client() as api:
        response = api.request(method, path, **kwargs)
        response.raise_for_status()
        return response.json()


@mcp.tool()
def list_hosts() -> dict[str, Any]:
    """List Worker Agents, their availability and capacity."""
    return request("GET", "hosts")


@mcp.tool()
def list_queue() -> list[dict[str, Any]]:
    """List jobs currently queued for this execution client."""
    return request("GET", "queue")


@mcp.tool()
def list_jobs() -> list[dict[str, Any]]:
    """List jobs submitted by this execution client."""
    return request("GET", "jobs")


@mcp.tool()
def list_job_images() -> dict[str, Any]:
    """Read the job image versions reported by the Orchestrator."""
    return request("GET", "job-images/versions")


@mcp.tool()
def submit_job(
    config: dict[str, Any],
    idempotency_key: Annotated[str, Field(min_length=8, max_length=160)],
    *,
    namespace: str = "demo",
    job_name: str | None = None,
    image_tag: str | None = None,
    target_host: str | None = None,
    target_worker_profile: str | None = None,
    inputs: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Submit a job on a published image with a resolved configuration and optional registered inputs."""
    if target_host and target_worker_profile:
        raise ValueError("Choose either a target host or a worker profile.")
    payload = {
        "config": config,
        "idempotency_key": idempotency_key,
        "namespace": namespace,
        "job_name": job_name,
        "image_tag": image_tag,
        "target_host": target_host,
        "target_worker_profile": target_worker_profile,
        "inputs": inputs,
    }
    return request("POST", "jobs", json={k: v for k, v in payload.items() if v is not None})


@mcp.tool()
def job_status(job_id: UUID) -> dict[str, Any]:
    """Read job status and its available scheduler information."""
    return request("GET", f"status/{job_id}")


@mcp.tool()
def job_progress(job_id: UUID) -> dict[str, Any]:
    """Read the latest progress published by the job."""
    return request("GET", f"progress/{job_id}")


@mcp.tool()
def job_logs(job_id: UUID, max_bytes: Annotated[int, Field(ge=1024, le=50000)] = 10000) -> dict[str, Any]:
    """Read a bounded chunk of the job logs."""
    return request("GET", f"logs-chunk/{job_id}", params={"max_bytes": max_bytes})


@mcp.tool()
def job_result(job_id: UUID) -> dict[str, Any]:
    """Read the job's result document when it is available."""
    return request("GET", f"result/{job_id}")


@mcp.tool()
def list_artifacts(job_id: UUID) -> dict[str, Any]:
    """List the relative paths, sizes and checksums of the artifacts available for this job."""
    return request("GET", f"artifacts/{job_id}")


@mcp.tool()
def download_artifact(job_id: UUID, artifact_path: str) -> dict[str, Any]:
    """Download a path from list_artifacts to this machine without overwriting existing files."""
    parts = artifact_path.split("/")
    if any(part in {"", ".", ".."} or "\\" in part or "\x00" in part for part in parts):
        raise ValueError("Use the relative artifact path reported by list_artifacts.")
    relative = PurePosixPath(*parts)
    root = Path(os.environ.get("BATUTA_DOWNLOAD_DIR") or ENV.parent / ".local/mcp-downloads").resolve()
    destination = root / str(job_id) / relative
    if not destination.parent.resolve().is_relative_to(root):
        raise ValueError("The destination must remain inside the download directory.")

    remote = "/".join(quote(part, safe="") for part in relative.parts)
    with client() as api, api.stream("GET", f"artifacts/{job_id}/{remote}") as response:
        response.raise_for_status()
        destination.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=destination.parent) as temp:
            for chunk in response.iter_bytes():
                temp.write(chunk)
            temp.flush()
            # Linking publishes the complete file atomically and refuses an existing path.
            os.link(temp.name, destination)
    return {"job_id": str(job_id), "artifact_path": artifact_path, "downloaded_to": str(destination)}


if __name__ == "__main__":
    mcp.run(transport="stdio")
