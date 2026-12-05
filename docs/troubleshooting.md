# Troubleshooting

This page helps you find out why something does not work. It starts with a checklist for a new installation, then covers problems in the order you usually meet them: the quickstart, a worker that stays offline, a submission that is rejected, a job that stays queued, a job that fails, and remote jobs.

## Checklist for a new installation

- [ ] The Job Orchestrator answers `GET /health` from every worker computer.
- [ ] Every worker ID is in `AVAILABLE_HOSTS`, and the special lists (`REMOTE_WORKER_HOSTS`, `UNION_WORKER_HOSTS`, `PERSISTENT_RECOVERY_WORKER_HOSTS`, `SLURM_WORKER_ID`) match the workers you run.
- [ ] Every worker appears as online in `GET /api/execution/v1/hosts`.
- [ ] Every Docker worker computer can write to the shared data folder.
- [ ] The job image tags you plan to use exist where each worker pulls them from.
- [ ] Each execution client has a token, the namespaces it needs and, if it registers inputs, an `input_root`.
- [ ] The private environment files are outside version control.

## Quickstart

**`init` fails because `.env` exists.** The command never overwrites settings. Keep the existing `.env`, or stop the stack and delete it to start again.

**The port is in use.** Run `python3 quickstart.py init --port 18012` on a fresh checkout.

**`verify` says the Worker Agent did not register.** Run `docker compose logs worker`. The worker needs the Docker socket at `/var/run/docker.sock` and must reach the Job Orchestrator container.

## A worker stays offline

A worker is online while its heartbeats arrive within `HOST_HEARTBEAT_TTL` seconds. Check these points in order.

1. Read the agent log, for example with `docker compose -f docker-compose.local.yml logs --tail=50`. Connection errors mean that `OPEVA_SERVER` is wrong or unreachable.
2. Check the address from inside the agent container. `localhost` there is the container itself, not the host.

   ```sh
   docker exec <agent container> python -c "import urllib.request; print(urllib.request.urlopen('http://orchestrator.example.org:8011/health').status)"
   ```

3. Check that the worker ID in the agent equals the entry in `AVAILABLE_HOSTS`.
4. For a laptop, run `sudo scripts/local_worker.sh status` to see the VPN, the mount and the container.

## A submission is rejected

| Response | Likely cause |
| --- | --- |
| 401 | Missing or wrong token, or `EXECUTION_CLIENTS_FILE` is not set on the Job Orchestrator. |
| 403 | The namespace is not granted to the client, or the client has no `input_root` for `POST /inputs`. |
| 409 | The idempotency key was already used with different content. Use a new key for a new request. |
| 400 with `deucalion_options` | `deucalion_options` was sent without the Slurm worker as `target_host`. |
| 400 with `dataset_name` or `dataset_path` | The configuration names a dataset that is not one of the job's registered inputs. |
| 400 with an image tag | The Union image `<tag><suffix>` or the Singularity image for the tag was not found on Docker Hub. |

## A job stays queued

A queued job waits until a suitable worker has a free slot. `GET /queue` and `GET /hosts` usually show why.

- The job names a `target_host` that is offline or busy.
- The job needs a GPU, but no online worker reports GPU support. Set `WORKER_ENABLE_GPU=true` on GPU workers.
- The job asks for the `cpu` profile. Workers that report GPU support, including cloud workers, do not take CPU-profile jobs.
- The job is meant for the Slurm worker but has no `target_host`. The Slurm worker takes only jobs addressed to it.
- The Slurm worker has reached `DEUCALION_MAX_ACTIVE_CPU_JOBS` or `DEUCALION_MAX_ACTIVE_GPU_JOBS`.

## A job fails

Read the job log with `GET /logs/{job_id}` and the status with `GET /status/{job_id}`. The status often carries an `error` field.

- **The image does not exist.** Docker workers try to pull the image and fall back to a local copy. If neither exists, the job fails. Check the tag, remembering that a submission without `image_tag` uses `latest`.
- **The job cannot find its configuration or inputs.** The shared folder is not mounted, or its path differs between machines. Check `findmnt` on the worker, `WORKER_SHARED_DATA_HOST` on the Job Orchestrator and `WORKER_REMAP_DATA_VOLUME` on the worker.
- **The image does not accept the arguments.** The entry point must accept `--config`, `--job_id` and `--base-dir`, as described in [Run your own jobs](jobs.md).
- **`stale_status`.** The worker stopped reporting and its heartbeat expired. If the worker was only briefly offline, as a laptop on a VPN often is, add it to `REMOTE_WORKER_HOSTS`.
- **A GPU error with `WORKER_REQUIRE_GPU=true`.** Docker could not allocate a GPU. Run the CUDA check from [Add your first worker](first-worker.md#docker-worker-on-a-lab-computer).

## Remote jobs

**A cloud job stays in `recovering`.** Remote compute succeeded and the worker is still installing results. Do not submit the job again. Check free space on the shared folder and the worker log, then retry the transfer with `POST /api/execution/v1/ops/jobs/{job_id}/recover`.

**A cloud worker asks for a login.** In device-flow mode the heartbeat carries a login URL and code. Complete the login in a browser. The keyring volume must persist across container restarts.

**A Slurm job fails with `deucalion_unreachable_timeout`.** SSH to the login node failed for longer than `DEUCALION_UNREACHABLE_GRACE_SECONDS`. Run the SSH check from the [Slurm worker checklist](slurm-worker.md#checklist).

**A Slurm job fails with `slurm_unknown_timeout`.** Slurm reported the state `UNKNOWN` for longer than `DEUCALION_UNKNOWN_STATE_TIMEOUT_SECONDS`.

**Slurm diagnostics.** `GET /api/execution/v1/deucalion/diagnostics` summarizes the Slurm worker as the Job Orchestrator sees it, and `GET /api/execution/v1/deucalion/partitions` returns the partition limits in use.
