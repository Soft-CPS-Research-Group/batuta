# Slurm worker

This page adds a worker that runs jobs on a supercomputer through Slurm. It explains how a Slurm job runs, then lists what you need, then gives the commands to start the worker, then the Job Orchestrator settings, then how to submit and tune Slurm jobs, and ends with a checklist.

The Slurm executor was first written for the Deucalion supercomputer, so its setting names begin with `DEUCALION_` and its executor value is `deucalion`. It works with other Slurm clusters when you set the cluster's own accounts, partitions and limits.

## How a Slurm job runs

The Slurm worker uses remote submission. It runs on the Job Orchestrator machine and performs these steps for each job.

1. It connects to the cluster's login node over SSH and checks that the remote root folder exists.
2. It downloads the job's Singularity image from an OCI repository into a cache under the remote root, if the image is not there yet.
3. It copies the configuration and any missing datasets to `<remote root>/runs/<job_id>/` and `<remote root>/datasets/`.
4. It submits the job with `sbatch` and follows it with `squeue` and `sacct`.
5. It copies logs and results back into the job folder.

If SSH stays unreachable for longer than `DEUCALION_UNREACHABLE_GRACE_SECONDS` (900 seconds by default), the worker marks the job as failed. The heartbeat to the Job Orchestrator continues independently of SSH.

## What you need

- An account on the cluster and an SSH key that can log in to its login node without a passphrase prompt.
- A `known_hosts` file that contains the login node's host key.
- A remote root folder on the cluster where Batuta may write, for example a project folder.
- The Slurm accounts and partitions to charge CPU and GPU jobs to.
- An OCI repository with a Singularity image for each job image tag you plan to run.

## Start the worker

Run these commands from the Worker Agent checkout on the Job Orchestrator machine.

```sh
export WORKER_ID=hpc-01
export OPEVA_SERVER=http://orchestrator.example.org:8011
export LOCAL_SHARED_DIR=/opt/opeva_shared_data OPEVA_SHARED_DIR=/opt/opeva_shared_data
export DEUCALION_SSH_HOST=login.hpc.example.org DEUCALION_SSH_USER=your-user
export DEUCALION_SSH_KEY_PATH_HOST=/etc/batuta/hpc/id_ed25519
export DEUCALION_SSH_KNOWN_HOSTS_HOST=/etc/batuta/hpc/known_hosts
export DEUCALION_REMOTE_ROOT=/projects/your-project/batuta
export DEUCALION_SLURM_ACCOUNT_CPU=your-cpu-account DEUCALION_SLURM_ACCOUNT_GPU=your-gpu-account
export DEUCALION_SLURM_PARTITION_CPU=your-cpu-partition DEUCALION_SLURM_PARTITION_GPU=your-gpu-partition
export DEUCALION_SIF_REPOSITORY=your-team/job-sif
docker build -t batuta-worker:local .
export WORKER_IMAGE=batuta-worker:local
docker compose -f docker-compose.deucalion.yml up -d
```

The Compose file mounts the key and the `known_hosts` file read-only into the agent container. In this Compose file `WORKER_IMAGE` names the agent image. `DEUCALION_REMOTE_ROOT` is required, and Compose stops with a message if it is not set.

Set the partitions explicitly. The built-in partition names apply only when the worker ID is `deucalion`.

The worker has three job slots by default (`DEUCALION_MAX_ACTIVE_JOBS`). The Job Orchestrator applies its own limits, described below, which allow one CPU job and one GPU job at a time by default. The [Slurm settings](configuration.md#slurm-executor) list every variable with its default.

## Configure the Job Orchestrator

Make these changes on the Job Orchestrator and restart it.

- Set `SLURM_WORKER_ID=hpc-01` and include `hpc-01` in `AVAILABLE_HOSTS`. Add it to `REMOTE_WORKER_HOSTS` as well.
- Set `JOB_SIF_REPOSITORY` to the same repository as `DEUCALION_SIF_REPOSITORY`. The Job Orchestrator looks the tag up on Docker Hub and rejects a Slurm submission with HTTP 400 when no Singularity image exists for that tag.
- Set `SLURM_PARTITION_LIMITS` to the partitions of your cluster. The value is a JSON array of objects with `partition`, `architecture`, `max_nodes`, `time_limit_seconds` and an optional `gpu` flag, for example:

  ```text
  SLURM_PARTITION_LIMITS=[{"partition":"batch","architecture":"x86_64","max_nodes":4,"time_limit_seconds":14400}]
  ```

- Raise `DEUCALION_MAX_ACTIVE_CPU_JOBS` and `DEUCALION_MAX_ACTIVE_GPU_JOBS` to run more Slurm jobs at once. Both default to 1.

A Slurm job may wait in the cluster queue for a long time. The Job Orchestrator allows a dispatched Slurm job to keep the same status for up to `DEUCALION_DISPATCH_STATUS_TTL` seconds, six hours by default, before it treats the status as stale.

## Submit and tune Slurm jobs

The Slurm worker only takes jobs addressed to it. Submit them with `"target_host": "hpc-01"`. Automatic jobs and worker profiles never reach it.

Each job uses the worker's default account, partition, time limit, CPUs, memory and GPUs. A job can override them in the submission field `deucalion_options`, which is accepted only together with the Slurm worker as `target_host`, or in its configuration under `execution.deucalion`. Both accept `account`, `partition`, `time`, `cpus_per_task`, `mem_gb`, `gpus`, `modules`, `required_paths`, `command_mode` and `datasets`. The keys `sif_path`, `sif_image` and `sif_version` are accepted only in the configuration, and the Job Orchestrator rejects them in `deucalion_options`.

A GPU partition needs `gpus` greater than zero, and a job with GPUs needs a GPU partition. The worker rejects other combinations.

## Checklist

- [ ] `ssh -i <key> your-user@login.hpc.example.org sinfo` works from the Job Orchestrator machine.
- [ ] The remote root exists, and the Singularity image for your job tag is published in the OCI repository.
- [ ] The worker log shows heartbeats and a successful SSH check.
- [ ] `SLURM_WORKER_ID` on the Job Orchestrator equals the worker's `WORKER_ID`, and that ID is in `AVAILABLE_HOSTS`.
