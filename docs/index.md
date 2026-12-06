---
myst:
  html_meta:
    description: "Batuta is the open-source research job orchestrator of the SoftCPS research group at ISEP and INESC TEC. It runs experiments on lab computers, laptops, cloud GPUs and Slurm supercomputers."
---

# Batuta

This page explains what Batuta is and where its name comes from, shows how its parts fit together and suggests a reading path through the rest of the documentation.

Batuta dispatches research experiments to the computers a group already has: lab computers, laptops, cloud GPUs and supercomputers. It was created by [Tiago Fonseca](https://github.com/calofonseca) at the [SoftCPS research group](https://www2.isep.ipp.pt/softcps/) (Software Technologies for Cyber-Physical Systems) of [ISEP](https://www.isep.ipp.pt/) and [INESC TEC](https://www.inesctec.pt/), and it is open source.

## Why the name

*Batuta* is the Portuguese word for a conductor's baton. A conductor does not play any instrument. With the baton, the conductor tells each musician when to come in, keeps everyone in time and brings the piece to its end. Batuta does the same for experiments. It does not run them itself. It decides which computer runs each job and when, starts the job's container there, follows its progress and collects the results when the job ends. The logo shows a conductor's hand holding a baton.

![A conductor seen from behind raises a baton in front of an orchestra. The players are a lab computer with a violin, a laptop with a cello, a cloud GPU with a trumpet and a supercomputer with a drum. On each music stand, instead of a score, there is a job with its state and progress: Running at 62%, Dispatched, Recovering and Queued.](images/batuta-conductor.svg)

## How it works

Batuta has two components:

- The **Job Orchestrator** is a FastAPI service backed by PostgreSQL. It records submissions, manages the queue, chooses a destination for each job and serves status, logs and artifacts.
- A **Worker Agent** runs on or near each computer that executes jobs. It claims work from the Job Orchestrator, runs it with Docker, Union (hosted Flyte on cloud GPUs) or Slurm over SSH, and reports progress back.

Users and programs talk to the Job Orchestrator from their **workspace** through the **Batuta API**. This repository adds three clients of that API: a quickstart script, an optional web console and an optional MCP server.

![Batuta architecture. The Job Orchestrator and the Worker Agents form Batuta, shown as a dashed box with the Batuta logo, and the workspace stays outside it. From the workspace, scripts, MCP clients and the web console register datasets, submit jobs and retrieve results through the Batuta API, the band at the top of the box. Worker Agents claim jobs, run them locally with Docker or submit them to the site's own scheduler, and report status and outputs.](images/batuta-architecture.png)

The optional web console shows jobs, workers and the queue in one view.

![The Batuta web console. A Hello Batuta job runs at 25% progress on the local Docker worker, which is online. The queue is empty.](images/console/console-jobs-running.png)

## Where to start

Follow the pages in this order if Batuta is new to you.

1. [Quickstart](quickstart.md) runs PostgreSQL, the Job Orchestrator and one CPU Docker worker on a single Linux host and checks them with a small job.
2. [Concepts](concepts.md) explains jobs, attempts, workers, the Batuta API and how Batuta recovers from lost workers.
3. [Add your first worker](first-worker.md) connects a lab computer and then a laptop to a Job Orchestrator on another machine.
4. [Cloud worker](cloud-worker.md) and [Slurm worker](slurm-worker.md) add remote destinations for GPU and supercomputer jobs.
5. [Run your own jobs](jobs.md) describes what a job image receives and how to submit, follow and collect jobs.
6. [Job states and progress](lifecycle.md) explains the job states, how a job reports progress and how Batuta estimates finish and start times.

The [configuration reference](configuration.md), the [troubleshooting checklists](troubleshooting.md) and the [reproducibility notes](reproducibility.md) are for looking things up when you need them.

## Source code

This repository contains the quickstart, the examples, the documentation, the web console and the MCP server. The implementation lives in two component repositories, pinned by the versions manifest `versions.env`:

- [Job Orchestrator](https://github.com/Soft-CPS-Research-Group/job_orchestrator_agent)
- [Worker Agent](https://github.com/Soft-CPS-Research-Group/job_worker_agent)

Batuta is released under the Apache License 2.0.

## Authors

Batuta was designed and developed by [Tiago Fonseca](https://github.com/calofonseca) at the [SoftCPS research group](https://www2.isep.ipp.pt/softcps/), ISEP and INESC TEC. To report a problem or suggest a change, open an issue in the [Batuta repository](https://github.com/Soft-CPS-Research-Group/batuta/issues).

```{toctree}
:hidden:
:caption: Start here

quickstart
concepts
```

```{toctree}
:hidden:
:caption: Deploy workers

workers
first-worker
cloud-worker
slurm-worker
```

```{toctree}
:hidden:
:caption: Use Batuta

jobs
lifecycle
console
mcp
```

```{toctree}
:hidden:
:caption: Reference

configuration
troubleshooting
reproducibility
```
