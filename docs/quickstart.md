# Quickstart

This page runs a complete Batuta installation on one Linux host and checks it with a small job. It covers the requirements first, then the four commands that build, start and verify the stack, then what each command did, and finally how to inspect and stop the stack.

The quickstart starts three containers: PostgreSQL, the Job Orchestrator and one CPU Worker Agent that runs jobs with the local Docker daemon. The example job, Hello Batuta, writes one JSON result and reports its progress.

## Requirements

- A Linux host with Python 3, Git, Docker Engine and Docker Compose v2.
- Docker reachable through the local Unix socket `/var/run/docker.sock`.
- A trusted machine. The Worker Agent mounts the Docker socket, so it controls that Docker daemon.

The quickstart uses only the Python standard library. You do not need to install Python packages.

## Install and run the example

Clone the repository and run these commands from its root.

```sh
git clone https://github.com/Soft-CPS-Research-Group/batuta.git
cd batuta
python3 quickstart.py init
docker compose build hello-image orchestrator worker
docker compose up -d --wait --no-build
python3 quickstart.py verify
```

A successful check ends with a line that says the job finished and that `results/hello.json` was downloaded. The Execution API then listens at `http://127.0.0.1:18011`.

If port 18011 is in use, run `python3 quickstart.py init --port 18012` on a fresh checkout instead of the plain `init` command.

## What the commands did

`python3 quickstart.py init` writes private settings and refuses to overwrite them if they already exist.

- `.env` holds a random Compose project name, the worker ID (the project name followed by `-cpu`), the data folder `.local/data`, the API port, a generated database password, a generated execution token, the user that runs the web console and the component revisions copied from `versions.env`.
- `.local/clients.json` registers one execution client called `demo`. It stores only the SHA-256 hash of the token, grants the client the namespace `demo` and gives it the input root `inputs/` in the shared data folder.
- `.local/data/inputs` is the folder for local datasets, which the [web console](console.md#datasets) can register as snapshots.

`docker compose build` builds three images. The Job Orchestrator and the Worker Agent are built from the exact source revisions in `versions.env`. The `hello-image` service builds the example job from `examples/hello`.

`docker compose up -d --wait --no-build` starts PostgreSQL, the Job Orchestrator and the Worker Agent, and waits until their health checks pass. The Job Orchestrator publishes port 8011 of its container on the loopback address only. Both the Job Orchestrator and the Worker Agent mount `.local/data` as the shared data folder.

`python3 quickstart.py verify` acts as an execution client. It performs these checks in order.

1. It waits up to 70 seconds for the worker to appear as online in `GET /hosts`.
2. It submits Hello Batuta to that worker with a random idempotency key.
3. It submits the identical request again and checks that the Job Orchestrator returns the same job ID.
4. It waits up to 120 seconds for the status `finished`.
5. It downloads `results/hello.json` and checks that it contains the job ID.

## Inspect and stop the stack

```sh
docker compose ps
docker compose logs worker
docker compose down
```

Compose keeps the PostgreSQL volume and the shared files under `.local/data` when you stop the stack. Run `docker compose down --volumes` to remove the database volume as well. To start again with new credentials, stop the stack, delete `.env` and run `init` again. The new settings use a new Compose project name and a new token.

Keep the API port and the worker interface on trusted networks. The quickstart is a single-host example. To add computers, continue with [Concepts](concepts.md) and then [Add your first worker](first-worker.md).

## Next steps

- Submit jobs from a browser with the [web console](console.md).
- Submit jobs from an AI assistant with the [MCP server](mcp.md).
- Package your own code as a job image with [Run your own jobs](jobs.md).
