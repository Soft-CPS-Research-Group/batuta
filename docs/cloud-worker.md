# Cloud worker

This page adds a worker that runs jobs on cloud GPUs through Union, a hosted Flyte service. It explains how the cloud worker runs a job, then lists what you need, then gives the commands to build and start the worker, then the Job Orchestrator settings, and ends with recovery notes and a checklist.

## How a cloud job runs

The cloud worker uses remote submission. For each job it performs these steps.

1. It packages the resolved configuration and the referenced datasets and uploads them to Union object storage.
2. It starts a remote run with two containers: the worker runner and the job image, which gets the GPU.
3. It follows the run and copies logs and progress back into the job folder.
4. When the remote compute succeeds, it reports `recovering`, downloads the results, installs them in the job folder and cleans up the remote side.

The cloud worker runs on the Job Orchestrator machine with the shared data folder mounted. Nothing on the cloud side needs a Docker socket or NFS.

## What you need

- An account and a project on a Union service.
- The cloud worker image, built from `Dockerfile.union` in the Worker Agent checkout and pushed to a registry that Union can pull from. The same image serves as the remote runner.
- Job images published with the tag suffix that the Job Orchestrator adds for cloud jobs (see below).
- A way to sign in: either a device-flow login kept in a persistent Docker volume, or an API key file mounted as a secret.

## Build and start the worker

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

Then add the sign-in material to the `docker run` command.

- **Device flow** (`UNION_AUTH_MODE=device_flow`). Mount the Flyte keyring from a persistent Docker volume. When a login is needed, the worker publishes a browser URL and code in its heartbeat, so they appear with the worker in the host list. The worker refreshes the stored credentials by itself after that.
- **API key** (`UNION_AUTH_MODE=api_key`, the default). Mount the key file read-only at the path in `FLYTE_API_KEY_FILE`, `/run/secrets/union_api_key` by default.

If the object storage uses a private certificate authority, mount its certificate and set `UNION_OBJECT_STORE_CA_FILE`. Set `UNION_CONTROL_PLANE_CA_FILE` only if the Union API endpoint itself uses a private certificate authority. Do not bake secrets or certificate files into either image.

The worker runs one job at a time by default. Set `WORKER_MAX_ACTIVE_JOBS` to allow several concurrent cloud runs. Recovering jobs count towards that limit.

The [Union settings](configuration.md#union-executor) list the timeouts, retry and recovery limits, and resource requests with their defaults. The [Worker Agent runtime guide](https://github.com/Soft-CPS-Research-Group/job_worker_agent/blob/a095bb754821f7c90d80096e32003f883ff59da9/docs/worker_runtime_overview.md#union-mode) describes the same settings from the implementation side.

## Configure the Job Orchestrator

Add the worker ID to these lists on the Job Orchestrator and restart it.

| Setting | Why |
| --- | --- |
| `AVAILABLE_HOSTS` | Makes the worker eligible for jobs. |
| `UNION_WORKER_HOSTS` | Marks the worker as a GPU worker, so it takes GPU and automatic jobs but not CPU-profile jobs, and applies the cloud image suffix. |
| `PERSISTENT_RECOVERY_WORKER_HOSTS` | Keeps a job whose remote compute has finished waiting for its results, instead of returning it to the queue. |
| `REMOTE_WORKER_HOSTS` | Gives the worker the longer stale grace period of remote workers. |

The Job Orchestrator appends `UNION_IMAGE_TAG_SUFFIX` to the image tag of cloud jobs. Its default is `-union-blackwell`. Either publish job images with that suffix, or set the suffix to an empty value. When a job names the cloud worker in `target_host`, the Job Orchestrator looks up `<JOB_IMAGE_REPOSITORY>:<tag><suffix>` on Docker Hub and rejects the submission with HTTP 400 if that image does not exist.

A user can send a job to the cloud worker with `target_host` set to its ID, or with `target_worker_profile` set to `gpu`.

## Recovery

The worker writes its state for each job to `jobs/<job_id>/.worker/union.json`. If the worker restarts, it finds the existing remote run and attaches to it again, even after a restart during upload or submission. Temporary failures of the Union service are retried with a bounded backoff and do not start a second run.

When the remote compute succeeded but the result transfer failed, the job stays in `recovering`. Do not submit the job again. Ask the worker to retry the transfer with `POST /api/execution/v1/ops/jobs/<job_id>/recover`. Before the download, the worker checks that the job folder has enough free space, keeping a reserve of `UNION_RECOVERY_MIN_FREE_GIB` GiB.

## Checklist

- [ ] The worker's heartbeat reaches the Job Orchestrator, and the login, when needed, has been completed.
- [ ] The worker ID is in `AVAILABLE_HOSTS`, `UNION_WORKER_HOSTS` and `PERSISTENT_RECOVERY_WORKER_HOSTS`.
- [ ] A job image with the expected tag, including the suffix, exists in the registry that Union pulls from.
- [ ] The shared data folder is mounted in the worker container at the path in `OPEVA_SHARED_DIR`.
