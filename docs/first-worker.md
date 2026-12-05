# Add your first worker

This page connects Docker workers on other computers to a Job Orchestrator. It first prepares the Job Orchestrator machine, then adds a lab computer on the same network, and then adds a laptop that connects over a VPN. Each part ends with a checklist.

Read [Deploy workers](workers.md) first. It explains which revision to check out and the settings that every worker needs. The commands below run from the root of the Worker Agent checkout.

## Prepare the Job Orchestrator machine

The quickstart listens on the loopback address only and knows a single worker. Before other computers can join, the Job Orchestrator machine needs four changes.

1. **Reachable API.** Workers must reach port 8011 of the Job Orchestrator. If you start from the quickstart `compose.yaml`, publish the port on an address of the private network instead of `127.0.0.1`.
2. **Known workers.** List every worker ID in `AVAILABLE_HOSTS`, for example `["lab-pc-01","laptop-01"]`. Add laptops and remote-submission workers to `REMOTE_WORKER_HOSTS` as well.
3. **Execution clients.** Give each person or program that submits jobs its own token, as described in [Execution clients](configuration.md#execution-clients).
4. **Shared data folder.** Keep the shared data folder at `/opt/opeva_shared_data` (the default of `VM_SHARED_DATA`) and export it over NFS to the computers that run Docker workers.

If the Docker daemon on the Job Orchestrator machine sees the shared folder under a different path from the Job Orchestrator container, set `WORKER_SHARED_DATA_HOST` to the daemon's path. Docker workers started with the Compose file below replace that path with their own mount (`WORKER_REMAP_DATA_VOLUME=true`), so each computer can mount the folder wherever it likes.

The [configuration reference](configuration.md#job-orchestrator) describes these settings in full.

## Docker worker on a lab computer

A lab computer on the same network as the Job Orchestrator mounts the shared folder over NFS and runs jobs as Docker containers through its own Docker daemon. This part covers the GPU check, the NFS mount, the worker settings and the start command, in that order.

**GPU computers only.** Install the NVIDIA Container Toolkit, then check that Docker can use the GPU before you start the worker.

```sh
docker run --rm --gpus all nvidia/cuda:12.4.1-base-ubuntu22.04 nvidia-smi
```

**Mount the shared folder and start the worker.**

```sh
sudo mkdir -p /mnt/opeva_shared
sudo mount -t nfs4 orchestrator.example.org:/opt/opeva_shared_data /mnt/opeva_shared
export WORKER_ID=lab-pc-01
export WORKER_CONTAINER_NAME="job-worker-$WORKER_ID"
export OPEVA_SERVER=http://orchestrator.example.org:8011
export LOCAL_SHARED_DIR=/mnt/opeva_shared OPEVA_SHARED_DIR=/mnt/opeva_shared
export WORKER_JOB_IMAGE=my-team/hello-job:latest
export WORKER_ENABLE_GPU=false
docker build -t batuta-worker:local .
export WORKER_AGENT_IMAGE=batuta-worker:local
mountpoint -q "$LOCAL_SHARED_DIR" && docker compose -f docker-compose.local.yml up -d
docker compose -f docker-compose.local.yml logs --tail=50
```

The `mountpoint` test starts the worker only if the shared folder is mounted. Set `WORKER_ENABLE_GPU=true` on a GPU computer.

Some details to keep in mind:

- The Compose file mounts the Docker socket so that the agent can start job containers next to itself. Use a computer you trust with that access.
- `WORKER_JOB_IMAGE` is only a fallback. The Job Orchestrator normally names the job image in each dispatch.
- The worker tries to pull the job image before each run. If the pull fails, it logs a warning and uses the local copy when one exists, so an image built only on this computer still runs.
- `docker-compose.local.yml` passes a fixed list of settings to the agent, shown in the [Docker executor settings](configuration.md#docker-executor). To set others, such as `WORKER_MAX_ACTIVE_JOBS` or `WORKER_DOCKER_PULL_POLICY`, add them to the `environment` section with a Compose override file.
- Add the NFS mount to `/etc/fstab` so that it returns after a reboot.
- For several computers, build the agent image from the same recorded revision on each one, or push it once and use its digest everywhere.

### Checklist

- [ ] `findmnt /mnt/opeva_shared` shows the NFS mount, and `touch /mnt/opeva_shared/.write-test` succeeds.
- [ ] The agent log shows heartbeats and no connection errors.
- [ ] The worker ID is in `AVAILABLE_HOSTS`, and the worker appears as online in `GET /api/execution/v1/hosts`.
- [ ] On a GPU computer, the CUDA check above prints the GPU and `WORKER_ENABLE_GPU=true` is set.

## Laptop over a VPN

A laptop outside the lab reaches the Job Orchestrator and the NFS export through the group's VPN. The helper script `scripts/local_worker.sh` does the following:

1. It brings up the NetworkManager VPN profile.
2. It mounts the shared folder.
3. It starts the Docker worker with `docker-compose.local.yml`.
4. While the worker runs, a watchdog checks the VPN and the mount every 30 seconds by default.
5. On `stop`, it asks the worker to stop taking jobs, waits for the active job to finish and then unmounts the folder.

The settings live in the private file `.local-worker.env`, which Git ignores.

```sh
test -e .local-worker.env || cp .local-worker.env.example .local-worker.env
# Edit WORKER_ID, OPEVA_SERVER, NFS_SERVER, NFS_EXPORT, MOUNT_POINT,
# VPN_CONNECTION (the NetworkManager profile name) and the GPU flags.
docker build -t job_worker_agent:local .
sudo scripts/local_worker.sh serve
sudo scripts/local_worker.sh status
sudo scripts/local_worker.sh logs
```

The example file names the agent image `job_worker_agent:local` in `WORKER_AGENT_IMAGE`, which the `docker build` line creates. `NFS_SERVER` has no default. The script stops with a message if it is empty. Set `VPN_CONNECTION` to the name of an existing NetworkManager profile. Leave it empty, or set `VPN_REQUIRED=0`, if the laptop reaches the network without a VPN. The [laptop helper settings](configuration.md#laptop-helper-script) lists every variable the script reads.

Add the laptop's worker ID to `REMOTE_WORKER_HOSTS` on the Job Orchestrator, so that a short VPN drop does not fail a running job straight away.

Before you shut the laptop down, run this command and wait for it to return.

```sh
sudo scripts/local_worker.sh stop
```

It asks the worker to finish the active job before it stops, and waits up to `SHUTDOWN_TIMEOUT` seconds (120 by default, 900 in the example file). If the job is still running at that point, run the command again to keep waiting. Use `stop --force` only when you accept that the active job is killed.

### Checklist

- [ ] The VPN profile connects, and `sudo scripts/local_worker.sh status` shows the mount and the running worker.
- [ ] The laptop's ID is in both `AVAILABLE_HOSTS` and `REMOTE_WORKER_HOSTS`.
- [ ] A GPU laptop has `WORKER_ENABLE_GPU=true`, and Docker can see the GPU.

## Next steps

- Send work to the new worker with `target_host` set to its ID, as described in [Run your own jobs](jobs.md).
- Add a [cloud worker](cloud-worker.md) or a [Slurm worker](slurm-worker.md) for GPU and supercomputer jobs.
