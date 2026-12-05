# MCP client

This page connects an MCP client, such as an AI assistant, to Batuta. It covers installing and configuring the local MCP server, the tools it offers, a walk-through of Hello Batuta and an automated check.

The Batuta MCP server in `batuta_mcp/` is a local stdio process. It submits and monitors jobs through the Execution API, like the quickstart script and the web console. Start the [quickstart](quickstart.md) before you connect a client.

## Install and configure

```sh
python3 -m venv .local/mcp-venv
.local/mcp-venv/bin/python -m pip install -r batuta_mcp/requirements.txt
.local/mcp-venv/bin/python -m batuta_mcp.server
```

In your MCP client, configure an stdio server with these values.

- **Command:** the absolute path to `.local/mcp-venv/bin/python`.
- **Arguments:** `-m batuta_mcp.server`.
- **Working directory:** the Batuta checkout. Alternatively, put the checkout on the process's `PYTHONPATH`.

The process reads the `.env` created by the quickstart. For another installation, pass these variables in the process environment.

| Variable | Meaning |
| --- | --- |
| `BATUTA_URL` | The Job Orchestrator origin. It must be HTTPS, or HTTP on a loopback address. |
| `BATUTA_TOKEN` | The execution token. It grants access to the namespaces and jobs of that execution client. |
| `BATUTA_DOWNLOAD_DIR` | Where downloads go. The default is `.local/mcp-downloads/`. |

Keep the token out of committed client configuration.

## Tools

| Tool | Purpose |
| --- | --- |
| `list_hosts` | List Worker Agents, their availability and capacity. |
| `list_queue` | List the client's queued jobs. |
| `list_jobs` | List the client's jobs. |
| `list_job_images` | Read the job image versions reported by the Job Orchestrator. |
| `submit_job` | Submit a job with a configuration, an idempotency key and optional namespace, job name, image tag, target host or worker profile, and inputs. |
| `job_status`, `job_progress`, `job_logs`, `job_result` | Follow a job. |
| `list_artifacts`, `download_artifact` | List a job's files and download one. |

## Run Hello Batuta

1. Call `list_hosts` and choose the quickstart CPU worker. For other installations, `list_job_images` reports the available image versions.
2. Call `submit_job` with namespace `demo`, the worker's ID in `target_host`, image tag `1`, config `{"message": "hello"}` and an idempotency key of your choice. Keep the returned job ID. If you retry the submission, use the same key and payload.
3. Call `job_status` until the job finishes. Use `list_queue`, `job_progress` and `job_logs` to investigate waiting or running work.
4. Call `list_artifacts` with the job ID and then `download_artifact` with `results/hello.json`. Check that the result contains the same job ID.

Downloads go to `.local/mcp-downloads/<job_id>/` and keep the artifact's relative path. Existing files are not overwritten.

## Automated check

To run the same steps programmatically against the running quickstart, use the smoke test.

```sh
.local/mcp-venv/bin/python -m batuta_mcp.smoke
```

It uses a real stdio client and verifies the submission, an idempotent retry and completion, calls the log and result tools, and checks the downloaded artifact's checksum and contents.
