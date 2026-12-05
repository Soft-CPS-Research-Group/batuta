# Use Batuta from an MCP client

The optional Batuta MCP server is a local stdio process. It submits and monitors jobs through the Batuta Execution API. Start the [quickstart](../README.md#install-and-run-the-example) before connecting the client.

```sh
python3 -m venv .local/mcp-venv
.local/mcp-venv/bin/python -m pip install -r batuta_mcp/requirements.txt
.local/mcp-venv/bin/python -m batuta_mcp.server
```

In your MCP client, configure an stdio server with the absolute path to `.local/mcp-venv/bin/python` as its command and `-m batuta_mcp.server` as its arguments. Set the working directory to the Batuta checkout, or put that checkout on the process's `PYTHONPATH`. The process reads the `.env` created by the quickstart. For another installation, inject `BATUTA_URL` (an HTTPS origin or loopback HTTP) and `BATUTA_TOKEN` through the process environment. Keep the token outside committed client configuration. The token grants access to the namespaces and jobs assigned to that execution client.

## Run Hello Batuta

1. Call `list_hosts` and choose the quickstart CPU worker. For other installations, `list_job_images` reports the available image versions.
2. Call `submit_job` with namespace `demo`, the worker's ID in `target_host`, image tag `1`, config `{"message": "hello"}`, and an idempotency key of your choice. Keep the returned job ID. Use the same key and payload if you retry the submission.
3. Call `job_status` until the job finishes. Use `list_queue`, `job_progress` and `job_logs` to investigate waiting or running work.
4. Call `list_artifacts` with the job ID and then `download_artifact` with `results/hello.json`. Check that the result contains the same job ID.

Downloads go to `.local/mcp-downloads/<job_id>/` and preserve the artifact's relative path. Set `BATUTA_DOWNLOAD_DIR` to choose another local directory. Existing files are preserved.

To run the same check programmatically against the running quickstart:

```sh
.local/mcp-venv/bin/python -m batuta_mcp.smoke
```

The check uses a real stdio client and verifies submission, an idempotent retry, completion, logs and the downloaded artifact's checksum and contents.
