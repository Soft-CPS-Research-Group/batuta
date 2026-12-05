# Deploying workers on separate hosts

![Example deployment](images/example-deployment.png)

First verify the [single-host quickstart](../README.md). Place the worker control plane and the shared storage on a trusted private network. Keep the site's addresses, credentials and account settings in its private Compose environment. Pin the Orchestrator and Worker Agent revisions recorded in `versions.env` when adapting these examples. The paths in the commands below are relative to the Worker Agent checkout.

Every Worker Agent needs the same few settings, whatever its environment:

- `WORKER_ID`: a unique name that appears in the Job Orchestrator's `AVAILABLE_HOSTS`.
- `OPEVA_SERVER`: the Job Orchestrator's address as seen from inside the agent container, for example `http://orchestrator.example.org:8011`.
- `WORKER_EXECUTOR`: `docker` (the default), `union` or `deucalion` for the Slurm executor.
- `WORKER_ENABLE_GPU` and `WORKER_REQUIRE_GPU`: set the first to `true` on computers with a GPU, and the second as well when a job must fail instead of falling back to the CPU.
- `LOCAL_SHARED_DIR` and `OPEVA_SHARED_DIR`: where the shared data folder is mounted on the worker computer and inside the agent container. Using the same path for both keeps the setup simple.

A Worker Agent sends a heartbeat every 30 seconds, and the Job Orchestrator shows the worker as online while these heartbeats arrive. A heartbeat proves that the worker can reach the Job Orchestrator, although a job may still fail if the worker cannot read its inputs, and for this reason each checklist below also checks the shared folder.

### Docker worker on a lab computer

A lab computer on the same network as the Job Orchestrator mounts the shared folder over NFS and runs jobs as Docker containers through the local Docker daemon. GPU jobs also need the NVIDIA Container Toolkit, and a CUDA container started with `--gpus all` shows whether Docker can use the GPU before the worker starts.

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

The Compose file mounts the Docker socket so that the agent can start job containers next to itself. Add the NFS mount to `/etc/fstab` so it returns after a reboot. For several computers, build from the same recorded revision on each one or use the digest of a shared image.

Checklist:

- [ ] `findmnt /mnt/opeva_shared` shows the NFS mount, and `touch /mnt/opeva_shared/.write-test` succeeds.
- [ ] The agent log shows heartbeats and no connection errors.
- [ ] The worker appears as online in the host list (see Section 4).

### Laptop over a VPN

A laptop outside the lab reaches the Job Orchestrator and the NFS export through the group's VPN. The helper script `scripts/local_worker.sh` brings up the NetworkManager VPN profile, mounts the shared folder, starts the Docker worker and stops it cleanly, letting the active job finish before the laptop disconnects. Its settings live in the private file `.local-worker.env`, which Git ignores.

```sh
test -e .local-worker.env || cp .local-worker.env.example .local-worker.env
# Edit WORKER_ID, OPEVA_SERVER, NFS_SERVER, NFS_EXPORT, MOUNT_POINT,
# VPN_CONNECTION (the NetworkManager profile name) and the GPU flags.
sudo scripts/local_worker.sh serve
sudo scripts/local_worker.sh status
sudo scripts/local_worker.sh logs
```

Add the laptop's worker ID to `REMOTE_WORKER_HOSTS` on the Job Orchestrator, so that a short VPN drop does not fail a running job straight away. Before shutting the laptop down, run `sudo scripts/local_worker.sh stop`, which asks the worker to stop taking jobs and waits for the active one. The [laptop notes](https://github.com/Soft-CPS-Research-Group/job_worker_agent/blob/main/docs/laptop_worker_notes.md) cover the NFS and VPN checks in more detail.

Checklist:

- [ ] The VPN profile connects, and `sudo scripts/local_worker.sh status` shows the mount and the running worker.
- [ ] The laptop's ID is in both `AVAILABLE_HOSTS` and `REMOTE_WORKER_HOSTS`.
- [ ] A GPU laptop has `WORKER_ENABLE_GPU=true`, and Docker can see the GPU.

### Cloud worker (remote submission)

A cloud worker sends jobs to a hosted Flyte service from Union, where they run on cloud GPUs. It uploads the configuration and the referenced datasets to the service's object storage, starts a remote run, follows it and installs the results back into the job folder. The cloud worker runs on the Job Orchestrator machine with the shared folder mounted and uses the separate image built from `Dockerfile.union`, with no Docker socket and no NFS on the cloud side. It also needs an account and a project on the Union service, and either a device-flow login kept in a persistent Docker volume or an API key file mounted as a secret.

```sh
docker build -f Dockerfile.union -t your-team/batuta-worker:paper .
docker push your-team/batuta-worker:paper
cat > cloud-worker.env <<'EOF'
WORKER_ID=cloud-01
WORKER_EXECUTOR=union
OPEVA_SERVER=http://orchestrator.example.org:8011
OPEVA_SHARED_DIR=/opt/opeva_shared_data
UNION_AUTH_MODE=device_flow
UNION_ENDPOINT=dns:///your-org.hosted.unionai.cloud
UNION_ORG=your-org
UNION_PROJECT=your-project
UNION_DOMAIN=development
UNION_RUNNER_IMAGE=your-team/batuta-worker:paper
UNION_GPU_COUNT=1
EOF
docker run -d --name worker-cloud --restart unless-stopped --env-file cloud-worker.env \
  -v /opt/opeva_shared_data:/opt/opeva_shared_data \
  your-team/batuta-worker:paper
```

Add the credential volume or the API key file, and any private certificate authority, as the [runtime guide](https://github.com/Soft-CPS-Research-Group/job_worker_agent/blob/48c3a5b24a9b0188fe467d4fffedd7c97a95b9ea/docs/worker_runtime_overview.md#union-mode) describes, since that guide also lists the timeouts, recovery settings and concurrency limits. On the Job Orchestrator, add the worker's ID to `AVAILABLE_HOSTS`, `UNION_WORKER_HOSTS` and `PERSISTENT_RECOVERY_WORKER_HOSTS`, so that a job whose remote compute has finished keeps waiting for its results instead of returning to the queue. The Job Orchestrator appends `UNION_IMAGE_TAG_SUFFIX` to the image tag of cloud jobs, so either publish job images with that suffix or set the suffix to an empty value.

Checklist:

- [ ] The worker's heartbeat reaches the Job Orchestrator, and the login, when needed, has been completed.
- [ ] The worker ID is in `AVAILABLE_HOSTS`, `UNION_WORKER_HOSTS` and `PERSISTENT_RECOVERY_WORKER_HOSTS`.
- [ ] A job image with the expected tag exists in the repository the cloud service pulls from.

### Slurm worker on a supercomputer

A Slurm worker connects to the supercomputer's login node over SSH, copies the configuration and any missing datasets, submits the job with `sbatch`, follows it with `squeue` and `sacct`, and copies logs and results back. On the supercomputer the job runs from a Singularity image, which the worker downloads from an OCI repository (`DEUCALION_SIF_REPOSITORY`, matching `JOB_SIF_REPOSITORY` on the Job Orchestrator) into a cache under the remote root. The worker runs on the Job Orchestrator machine, with an SSH key that can log in to the cluster and a `known_hosts` file, both mounted read-only.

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
export WORKER_AGENT_IMAGE=batuta-worker:local
docker compose -f docker-compose.deucalion.yml up -d
```

Set `SLURM_WORKER_ID=hpc-01` on the Orchestrator and include `hpc-01` in `AVAILABLE_HOSTS`. Submit Slurm jobs with `"target_host": "hpc-01"`. Configure the remote root, account and partition for your cluster. The setting names beginning `DEUCALION_` remain part of the deployment contract. You can set `SLURM_PARTITION_LIMITS` to an array of site-specific partition objects with `partition`, `architecture`, `max_nodes`, `time_limit_seconds` and optional `gpu`.

Checklist:

- [ ] `ssh -i <key> your-user@login.hpc.example.org sinfo` works from the Job Orchestrator machine.
- [ ] The remote root exists, and the Singularity image for your job tag is published in the OCI repository.
- [ ] The worker log shows heartbeats and a successful SSH check.
