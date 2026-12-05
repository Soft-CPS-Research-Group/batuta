# Deploy workers

This page prepares you to run Worker Agents on computers other than the Job Orchestrator host. It first shows an example deployment, then lists what to prepare and the settings that every worker needs, and finally points to the page for each kind of worker.

Complete the [quickstart](quickstart.md) first, so that you know what a working installation looks like.

![Example deployment. The orchestrator machine runs the Job Orchestrator, the shared data folder, an optional Docker worker, a cloud worker that submits to Union over HTTPS and a Slurm worker that submits to a supercomputer over SSH. A lab computer and a laptop on a VPN run Docker workers that reach the Job Orchestrator over HTTPS and the shared data folder over NFS.](images/example-deployment.png)

The figure shows one Job Orchestrator machine with four kinds of worker. Docker workers run jobs on their own computers. The cloud and Slurm workers run on the orchestrator machine and submit jobs to remote systems.

## Before you start

- Place the worker interface and the shared data folder on a trusted private network. The worker interface does not use execution tokens.
- Keep each site's addresses, credentials and account settings in private Compose environment files. Do not commit them.
- Pin the Job Orchestrator and Worker Agent revisions recorded in `versions.env`. The commands on these pages run inside a checkout of the [Worker Agent repository](https://github.com/Soft-CPS-Research-Group/job_worker_agent) at that revision, and the paths are relative to its root.

To check out the pinned Worker Agent revision, read the commit after the `#` in `BATUTA_WORKER_SOURCE`.

```sh
git clone https://github.com/Soft-CPS-Research-Group/job_worker_agent.git
cd job_worker_agent
git checkout "$(grep BATUTA_WORKER_SOURCE ../batuta/versions.env | cut -d'#' -f2)"
```

Adjust `../batuta` to the location of your Batuta checkout.

## Settings every worker needs

Every Worker Agent needs these settings, whatever its executor.

`WORKER_ID`
: A unique name for the worker. It must also appear in the Job Orchestrator setting `AVAILABLE_HOSTS`.

`OPEVA_SERVER`
: The Job Orchestrator address as seen from inside the agent container, for example `http://orchestrator.example.org:8011`.

`WORKER_EXECUTOR`
: `docker` (the default), `union` or `deucalion`. The `deucalion` value selects the Slurm executor.

`WORKER_ENABLE_GPU` and `WORKER_REQUIRE_GPU`
: Set the first to `true` on computers with a GPU. Set the second to `true` as well when a job must fail instead of falling back to the CPU.

`LOCAL_SHARED_DIR` and `OPEVA_SHARED_DIR`
: Where the shared data folder is mounted on the worker computer and inside the agent container. Using the same path for both keeps the setup simple.

The setting names that begin with `OPEVA_` and `DEUCALION_` are historical names that existing installations depend on. They keep these names in Batuta.

The [configuration reference](configuration.md#worker-agent) lists every setting with its default.

## Choose a worker

| Worker | Executor | Runs the job | Page |
| --- | --- | --- | --- |
| Lab computer | `docker` | On the same computer | [Add your first worker](first-worker.md#docker-worker-on-a-lab-computer) |
| Laptop over a VPN | `docker` | On the laptop | [Add your first worker](first-worker.md#laptop-over-a-vpn) |
| Cloud GPU | `union` | On Union | [Cloud worker](cloud-worker.md) |
| Supercomputer | `deucalion` | On a Slurm cluster | [Slurm worker](slurm-worker.md) |

After each worker starts, check that it appears as online. The [troubleshooting page](troubleshooting.md) explains how to read the host list and what to check when a worker stays offline.
