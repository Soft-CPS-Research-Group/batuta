# Concepts

This page explains the ideas you need to run Batuta beyond the quickstart. It starts with experiments, jobs and attempts, then describes the Job Orchestrator, the Worker Agent and the two interfaces between them, then compares direct execution with remote submission, and ends with heartbeats and recovery.

## Experiments, jobs and attempts

An **experiment** is one combination of code version, configuration, data and random seed. Submitting it creates one job. A group of experiments, for example one controller trained with several seeds, forms a study or a set of experiments. Batuta does not store experiments or studies as separate objects. A job configuration can carry names in `metadata.experiment_name` and `metadata.run_name`, and the Job Orchestrator records these names with the job. Jobs without them are recorded as `UnnamedExperiment` and `UnnamedRun`.

A **job** is one submission. It has a job ID, a resolved configuration, a job image tag, an optional list of registered inputs and a destination. The destination is one of the following.

- A specific worker, given as `target_host`.
- A worker profile, given as `target_worker_profile` with the value `cpu` or `gpu`.
- Neither, in which case the Job Orchestrator dispatches the job to any eligible worker.

An **attempt** is one dispatch of a job to a worker. When a worker claims a job, the Job Orchestrator gives the attempt a number and a secret token, and the worker includes both in every status update. If the job returns to the queue, the old token stops working. Updates from the superseded attempt are rejected with HTTP 409, and current workers stop the superseded container, Slurm job or Union run. This is called attempt fencing.

A job moves through these states.

| State | Meaning |
| --- | --- |
| `launching`, `queued` | Accepted and waiting for a worker. |
| `dispatched` | Claimed by a worker. |
| `setup` | The worker is preparing the run, for example by staging inputs. |
| `running` | The job is running. |
| `recovering` | Remote compute on Union succeeded and the worker is installing the results. |
| `stop_requested` | An operator asked an active job to stop. |
| `finished`, `failed`, `stopped`, `canceled` | Terminal states. |

The normal path is `queued`, `dispatched`, `setup`, `running` and then `finished` or `failed`. A Union job passes through `recovering` before `finished`. A job cancelled before it starts ends as `canceled`. An active job that is asked to stop goes through `stop_requested` to `stopped`. [Job states and progress](lifecycle.md) shows these transitions in a diagram and follows one job through two attempts.

## Job Orchestrator

The Job Orchestrator is a FastAPI service. In production it keeps job records, queue reservations, submission identities and job organization in PostgreSQL. It also uses a shared data folder, `/opt/opeva_shared_data` by default, for each job's files.

```text
<shared data folder>/
  jobs/<job_id>/       resolved configuration, status, logs, progress and results
  datasets/            dataset snapshots referenced by jobs
```

Back up the shared data folder together with the database. A database restore alone does not restore result files or models.

The Job Orchestrator does not run jobs itself. It decides which worker may take each job, for example by matching a GPU job only to workers that report GPU support, and it hands out complete dispatch payloads when workers ask for work.

## Worker Agent

A Worker Agent is a long-running process, usually a container, with a unique worker ID. It repeats three actions:

1. It sends a heartbeat to the Job Orchestrator.
2. When it has a free slot, it asks for the next job.
3. It runs each claimed job through its executor and reports status, progress and the outcome.

The executor is chosen with `WORKER_EXECUTOR`.

| Executor | Where the job runs | Typical host for the Worker Agent |
| --- | --- | --- |
| `docker` | A container on the same computer, started through the local Docker daemon. | A lab computer, a laptop or the quickstart host. |
| `union` | A remote run on Union, a hosted Flyte service with cloud GPUs. | The Job Orchestrator machine. |
| `deucalion` | A Slurm job on a supercomputer, started over SSH and run from a Singularity image. | The Job Orchestrator machine. |

The **agent image** contains the Worker Agent. The **job image** contains your algorithm or simulator. They are separate images.

A worker ID must appear in the Job Orchestrator setting `AVAILABLE_HOSTS` before the worker can receive jobs. Being listed there makes a worker eligible. The heartbeat makes it online.

## Batuta API and worker interface

The Job Orchestrator exposes two HTTP interfaces.

The **Batuta API** is for people and programs that submit jobs, and the Job Orchestrator serves it under `/api/execution/v1`. These people and programs work from a **workspace**, the place where a team prepares its experiments and looks at their results, such as the team members' own computers or a shared training platform, and the workspace stays outside Batuta. The quickstart script, the web console and the MCP server all use the Batuta API. Each execution client has a bearer token and a list of namespaces. The operator lists clients in a JSON file named by `EXECUTION_CLIENTS_FILE`, which stores the SHA-256 hash of each token, never the token itself. A client sees only its own jobs in its granted namespaces. Submissions carry an idempotency key of 8 to 160 characters. Resending the same request with the same key returns the same job ID, and reusing a key with different content returns HTTP 409.

The **worker interface** at `/api/agent/` is for Worker Agents. Workers post heartbeats, claim jobs, publish status updates and poll for stop requests through it. Workers never read the database or the queue directly. They do not need execution tokens, and they do not need access to any client's database.

The [Run your own jobs](jobs.md) page lists the Batuta API calls in the order you use them.

## Direct execution and remote submission

Batuta supports two ways of running a job.

**Direct execution.** A Docker worker runs the job on its own computer. The worker mounts the shared data folder into the job container at `/data`, so the job reads its configuration and inputs and writes its results straight into the job folder. The computer needs Docker and a mount of the shared data folder, usually over NFS.

**Remote submission.** A Union or Slurm worker does not run the job itself. It runs next to the Job Orchestrator with the shared data folder mounted, copies the configuration and inputs to the remote system, starts the remote run, follows it and copies logs and results back into the job folder. The remote system never mounts the shared data folder. This suits destinations that the lab network cannot reach directly, such as a cloud service or a supercomputer.

The [example deployment](workers.md) combines both kinds of worker around one Job Orchestrator.

## Heartbeats and recovery

A Worker Agent sends a heartbeat every 30 seconds by default (`WORKER_HEARTBEAT_INTERVAL`). The Job Orchestrator reports a worker as online while its last heartbeat is newer than `HOST_HEARTBEAT_TTL`, 60 seconds by default. Offline workers stay visible, so you can still inspect their queued jobs. A heartbeat proves that the worker reaches the Job Orchestrator. It does not prove that the worker can read the job's inputs, so the worker checklists also test the shared folder.

While a job runs, the worker repeats the `running` status so the Job Orchestrator knows the job is alive. Every 15 seconds by default (`STALE_RECONCILIATION_INTERVAL`), the Job Orchestrator looks for active jobs whose status has not been updated for longer than `JOB_STATUS_TTL`, 300 seconds by default. A job is left alone while its worker's recent heartbeat still lists it as active. Otherwise the Job Orchestrator acts as follows.

- A `dispatched` or `setup` job returns to the queue, keeping its original destination.
- A `running` or `stop_requested` job is marked as `failed`.
- A `recovering` job is never moved. It waits until the worker installs its result or an operator stops it.

A heartbeat counts as recent for `HOST_HEARTBEAT_TTL` plus a grace period. The grace period is `WORKER_STALE_GRACE_SECONDS` (120 seconds) for most workers and `REMOTE_WORKER_STALE_GRACE_SECONDS` (1800 seconds) for workers listed in `REMOTE_WORKER_HOSTS`. Put laptops and remote-submission workers in that list so that a short network drop does not fail their jobs.

Union workers save their progress in `jobs/<job_id>/.worker/union.json`. For workers listed in `PERSISTENT_RECOVERY_WORKER_HOSTS`, the Job Orchestrator keeps such a job for the same worker instead of returning it to the queue. After a restart, the worker reattaches to the existing remote run and does not start a second one. If remote compute succeeded but the result transfer failed, an operator can retry the transfer without running the computation again.

Before you return a job to the queue by hand, check its status, the worker's last heartbeat and the attempt number. A disconnected worker may still be running the job.
