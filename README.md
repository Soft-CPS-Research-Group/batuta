# Batuta

<img src="docs/images/batuta-logo-maestro.png" alt="Batuta logo" width="420">

Batuta dispatches research experiments to the computers a group already has. The Job Orchestrator records submissions, manages the queue and serves artifacts. Worker Agents run jobs through Docker, Union or Slurm and report their progress back to the Orchestrator.

**Documentation:** [soft-cps-research-group.github.io/batuta](https://soft-cps-research-group.github.io/batuta/) covers the quickstart, concepts, worker deployment, configuration and troubleshooting. Its sources are in [docs/](docs/).

![Batuta architecture. Scripts, MCP clients and the web console submit jobs and retrieve results through the Execution API. Worker Agents claim jobs, run them locally with Docker or submit them to a remote scheduler, and report status and outputs.](docs/images/batuta-architecture.png)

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

Compose keeps the PostgreSQL volume and the shared files under `.local/data` when you stop the stack. Keep the port and worker API on trusted networks. For a multi-host installation, see the [worker deployment guide](docs/workers.md).

## Optional web console

On a fresh checkout, initialise the local settings and build the quickstart images. If you already ran the quickstart, keep your existing settings and rebuild the Hello image if it predates the console.

```sh
python3 quickstart.py init
docker compose build hello-image orchestrator worker
docker compose --profile console up -d --wait --build
```

Open [http://127.0.0.1:18080](http://127.0.0.1:18080). On **Jobs**, wait for the local Docker worker to show as **Online** on the right, above the **Queue**. Select **New job**, **Load Hello Batuta**, and then **Submit job**. The example runs for about ten seconds. Follow its status and progress in the job row. When the status reads **Finished**, use that row’s **Logs** to see the greeting and **Artifacts** to download `results/hello.json`. Its `job_id` matches the ID in the row.

To run your own job, import a YAML or JSON file in **New job**, choose an image tag from the Orchestrator’s configured repository, and select a worker or a CPU or GPU profile. Leaving the tag blank uses the Orchestrator’s default image. **Automatic** delegates the destination to the Orchestrator. Use an image that is available to the selected worker and accepts the Batuta job arguments. In the quickstart, tag a locally installed job image as `<compose-project>/hello:<tag>`. **Queue** shows pending jobs visible to the execution client, and **Jobs** shows its history in the configured namespace.

Batuta ships with the **Hello Batuta** configuration. Open **Configs** or use a job row’s **Config** action to preview or download its resolved YAML. The configuration fields and dataset format need to match the job image.

Unzip a dataset export into `.local/data/inputs` as one folder. For CityLearn, put `schema.json` at that folder’s root. Select the folder under **Dataset** in the launcher. Importing a configuration preselects a matching local folder or a single registered snapshot when it matches `dataset_name`. On submission, the console registers an immutable snapshot and updates any top-level or `simulator` fields named `dataset_name` and `dataset_path` in the submitted configuration. Open **Datasets** to reuse a snapshot from an earlier job. **Advanced dataset inputs** accepts names and SHA-256 digests for other registered snapshots. [Execution API input contract](https://github.com/Soft-CPS-Research-Group/job_orchestrator_agent/blob/ecdfbfd29aa2ab78570d74c3ed014cd63f802c80/docs/execution-boundary.md)

For an existing quickstart created before local dataset folders were supported, run this once while the local worker is idle.

```sh
python3 quickstart.py enable-inputs
docker compose --profile console build console
docker compose --profile console up -d --wait --no-deps --force-recreate orchestrator console
```

The console server uses the generated `BATUTA_TOKEN` from `.env` to call Execution API v1. The browser uses the console’s local HTTP origin. Anyone who can reach the console can act with that execution client’s permissions, so use it on a trusted local machine. The published address is loopback. Set `BATUTA_CONSOLE_PORT` in `.env` to change the port, or `BATUTA_CONSOLE_NAMESPACE` to select another namespace granted to the token. The quickstart grants `demo`.

Stop just the console or take down the quickstart stack.

```sh
docker compose --profile console stop console
# Or stop the entire stack:
docker compose --profile console down
```

### Try a YAML job with a local dataset

With the console running, create a small dataset and a matching configuration from the repository root.

```sh
mkdir -p .local/data/inputs/demo-dataset
printf '%s\n' '{"message":"Hello from a local dataset"}' > .local/data/inputs/demo-dataset/schema.json
cat > .local/demo-dataset.yaml <<'YAML'
message: hello
dataset_name: demo-dataset
dataset_path: ./datasets/demo-dataset/schema.json
YAML
```

In **New job**, select **Import YAML or JSON** and open `.local/demo-dataset.yaml`. The **Dataset** field should preselect `demo-dataset`. Enter `1` for **Image tag** and select **Submit job**.

After the job finishes, open **Config** in its row. The resolved dataset name starts with `execution_` and the path points to `schema.json` in that snapshot. **Datasets** lists `demo-dataset` under **Registered snapshots**. The Hello image writes `results/hello.json` with its standard greeting. This example verifies dataset registration and binding. Use a job image that reads the dataset to run a workload against it.

## Optional MCP server

The local MCP server lets an MCP client submit jobs, inspect status and logs, and download artifacts. It uses the same Execution API as the quickstart and the web console. See the [MCP guide](docs/mcp.md) to connect a client and run Hello Batuta.

## Source and reproducibility

This repository contains the example environment and documentation. The [Job Orchestrator](https://github.com/Soft-CPS-Research-Group/job_orchestrator_agent) and [Worker Agent](https://github.com/Soft-CPS-Research-Group/job_worker_agent) contain the implementation. [versions.env](versions.env) records the source revisions used by the quickstart. Cite the corresponding [Batuta release](https://github.com/Soft-CPS-Research-Group/batuta/releases) for a reproducible installation.
