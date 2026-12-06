# Batuta

<img src="docs/images/batuta-logo-maestro.png" alt="Batuta logo" width="420">

Batuta dispatches research experiments to the computers a group already has. Like a conductor's baton (*batuta* in Portuguese), it tells each computer which job to run and when. The Job Orchestrator records submissions, manages the queue and serves artifacts. Worker Agents run jobs through Docker, Union or Slurm and report their progress back to the Orchestrator.

**Documentation:** [soft-cps-research-group.github.io/batuta](https://soft-cps-research-group.github.io/batuta/) covers the quickstart, concepts, worker deployment, configuration and troubleshooting. Its sources are in [docs/](docs/).

![Batuta architecture. The Job Orchestrator and the Worker Agents form Batuta, shown as a dashed box with the Batuta logo, and the workspace stays outside it. From the workspace, scripts, MCP clients and the web console register datasets, submit jobs and retrieve results through the Batuta API, the band at the top of the box. Worker Agents claim jobs, run them locally with Docker or submit them to the site's own scheduler, and report status and outputs.](docs/images/batuta-architecture.png)

The quickstart runs PostgreSQL, the Orchestrator and one CPU Docker worker on a single Linux host. The example uses generated local credentials and a tiny job that writes one JSON result. It needs Python 3, Git, Docker Engine and Docker Compose v2. Docker must be reachable through the local Unix socket. Use a trusted machine for the worker because it controls that Docker daemon.

## Install and run the example

Clone this repository and run these commands from its root.

```sh
python3 quickstart.py init
docker compose build hello-image orchestrator worker
docker compose up -d --wait --no-build
python3 quickstart.py verify
```

The check signs in with the generated execution token, waits for the worker, submits a job, verifies that an identical request returns the same ID, waits for the job to finish and downloads `results/hello.json`. The API listens at `http://127.0.0.1:18011`. Use `python3 quickstart.py init --port 18012` on a fresh checkout if that port is in use.

```sh
docker compose ps
docker compose logs worker
docker compose down
```

Compose keeps the PostgreSQL volume and the shared files under `.local/data` when you stop the stack. Keep the port and worker API on trusted networks. For a multi-host installation, see [Deploy workers](https://soft-cps-research-group.github.io/batuta/workers.html).

## Optional web console

The web console runs next to the quickstart and lets you submit jobs, follow their progress, read logs, download artifacts and attach local datasets from a browser.

```sh
docker compose --profile console up -d --wait --build
```

Open [http://127.0.0.1:18080](http://127.0.0.1:18080). The [web console guide](https://soft-cps-research-group.github.io/batuta/console.html) walks through Hello Batuta, your own YAML jobs and local datasets.

![The Batuta web console. A Hello Batuta job runs at 25% progress on the local Docker worker, which is online.](docs/images/console/console-jobs-running.png)

## Optional MCP server

The local MCP server lets an MCP client submit jobs, inspect status and logs, and download artifacts. It uses the same Batuta API as the quickstart and the web console. See the [MCP guide](https://soft-cps-research-group.github.io/batuta/mcp.html) to connect a client and run Hello Batuta.

## Source and reproducibility

This repository contains the example environment and documentation. The [Job Orchestrator](https://github.com/Soft-CPS-Research-Group/job_orchestrator_agent) and [Worker Agent](https://github.com/Soft-CPS-Research-Group/job_worker_agent) contain the implementation. [versions.env](versions.env) records the source revisions used by the quickstart. Cite the corresponding [Batuta release](https://github.com/Soft-CPS-Research-Group/batuta/releases) for a reproducible installation.

Batuta was created by [Tiago Fonseca](https://github.com/calofonseca) at the [SoftCPS research group](https://www2.isep.ipp.pt/softcps/), ISEP and INESC TEC.
