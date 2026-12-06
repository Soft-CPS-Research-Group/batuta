# Configuration reference

This page lists the settings of Batuta and their defaults. It covers the Job Orchestrator first, then the Worker Agent with its Docker, Union and Slurm executors, then the laptop helper script, and finally the settings of this repository's quickstart, web console and MCP server.

All settings are environment variables. The defaults below come from the source code at the revisions pinned in `versions.env` (Job Orchestrator 1.6.1 and Worker Agent 0.8.4). When a Compose file in a component repository sets a different value, the table says so.

A few defaults still name the original project's images or the Deucalion supercomputer. The tables mark them as "project default". Set your own value for these in every new installation.

## Job Orchestrator

Lists are JSON arrays, for example `AVAILABLE_HOSTS=["lab-pc-01","hpc-01"]`. Maps are JSON objects. Restart the Job Orchestrator after you change a setting.

### Storage and database

| Setting | Default | Description |
| --- | --- | --- |
| `JOB_DATABASE_URL` | unset | PostgreSQL URL of the job store, for example `postgresql+psycopg2://user:password@db:5432/batuta`. When unset, the Job Orchestrator uses an optional file-backed store meant for development, not the production queue. |
| `VM_SHARED_DATA` | `/opt/opeva_shared_data` | The shared data folder as seen by the Job Orchestrator. |
| `WORKER_SHARED_DATA_HOST` | unset, which means `VM_SHARED_DATA` | The same folder as seen by the Docker daemon that starts job containers. Set it when the two paths differ. |
| `JOBS_DIR` | `/opt/opeva_shared_data/jobs` | Job folders. |
| `DATASETS_DIR` | `/opt/opeva_shared_data/datasets` | Dataset snapshots. |
| `CONFIGS_DIR` | `/opt/opeva_shared_data/configs` | Configuration files of the older submission route. |
| `QUEUE_DIR` | `/opt/opeva_shared_data/queue` | Queue files of the file-backed store. |
| `JOB_TRACK_FILE` | `/opt/opeva_shared_data/job_track.json` | Job registry of the file-backed store. |
| `QUEUE_CLAIM_TTL` | `300` | Seconds after which an unconfirmed queue claim is released. |

The five path defaults are fixed paths. Changing `VM_SHARED_DATA` alone does not move them, so set all of them when you use another folder.

### Execution clients

| Setting | Default | Description |
| --- | --- | --- |
| `EXECUTION_CLIENTS_FILE` | unset | JSON file that defines the execution clients. Without it, the Batuta API rejects every request. |
| `EXECUTION_PIN_IMAGES` | `false` | When `true`, a submission pins its image variants to exact digests before dispatch. |
| `EXECUTION_LEGACY_OWNER` | unset | Client ID that owns jobs created before execution clients existed. |
| `TRAINING_SERVICE_TOKEN` | unset | Shared secret that the older `/run-simulation` route requires for workspace submissions. Unset disables the check. |

The clients file maps each client ID to its record.

```json
{
  "demo": {
    "token_sha256": "<SHA-256 of the token>",
    "namespaces": ["demo"],
    "input_root": "/opt/opeva_shared_data/inputs",
    "operator": false
  }
}
```

`namespaces` may contain `"*"` to grant every namespace. `input_root` is optional. `POST /inputs` requires it and accepts only folders below it. `operator` is optional and allows worker administration routes. The quickstart writes a file with the first three fields.

To add a client, generate a token, give the token to the person or program that will use it, and store only its hash in the clients file. This command prints both.

```sh
python3 -c "import hashlib, secrets; t = secrets.token_urlsafe(32); print('token:', t); print('token_sha256:', hashlib.sha256(t.encode()).hexdigest())"
```

The Job Orchestrator reads the clients file on every request, so a new client works without a restart.

### Workers and dispatch

| Setting | Default | Description |
| --- | --- | --- |
| `AVAILABLE_HOSTS` | `["local","server"]` | Worker IDs that may receive jobs. |
| `REMOTE_WORKER_HOSTS` | `[]` | Workers that get the longer stale grace period, such as laptops and remote-submission workers. |
| `UNION_WORKER_HOSTS` | `[]` | Cloud workers. They are treated as GPU workers, skip CPU-profile jobs and their image tags get `UNION_IMAGE_TAG_SUFFIX`. |
| `PERSISTENT_RECOVERY_WORKER_HOSTS` | `[]` | Workers whose jobs stay with them while a saved remote run is unfinished or unacknowledged. |
| `JETSON_WORKER_HOSTS` | `["jetson-xavier"]` | Workers on NVIDIA Jetson devices. They are treated as GPU workers and their image tags get `JETSON_IMAGE_TAG_SUFFIX`. |
| `HOST_HEARTBEAT_TTL` | `60` | Seconds after the last heartbeat during which a worker counts as online. |
| `WORKER_STALE_GRACE_SECONDS` | `120` | Extra seconds before a silent worker's heartbeat stops protecting its jobs. |
| `REMOTE_WORKER_STALE_GRACE_SECONDS` | `1800` | The same grace period for workers in `REMOTE_WORKER_HOSTS`. |
| `JOB_STATUS_TTL` | `300` | Seconds without a status update after which an active job is treated as stale. |
| `STALE_RECONCILIATION_INTERVAL` | `15.0` | Seconds between stale-job checks. `0` turns the background check off. |
| `CORS_ALLOWED_ORIGINS` | `localhost` and `127.0.0.1` on ports 3000, 5173, 8006 and 8011 | Browser origins allowed to call the API, as a JSON list or a comma-separated list. Setting it replaces the defaults. |

### Slurm destination

| Setting | Default | Description |
| --- | --- | --- |
| `SLURM_WORKER_ID` | `deucalion` (project default) | The worker ID of the Slurm worker. That worker receives only jobs addressed to it. |
| `SLURM_PARTITION_LIMITS` | unset | JSON array of partition objects with `partition`, `architecture`, `max_nodes`, `time_limit_seconds` and optional `gpu`. When unset and `SLURM_WORKER_ID` is `deucalion`, the Job Orchestrator uses the published Deucalion partitions. Otherwise no limits apply. |
| `DEUCALION_MAX_ACTIVE_CPU_JOBS` | `1` | Active CPU jobs allowed on the Slurm worker. |
| `DEUCALION_MAX_ACTIVE_GPU_JOBS` | `1` | Active GPU jobs allowed on the Slurm worker. |
| `DEUCALION_DISPATCH_STATUS_TTL` | `21600` | Seconds a dispatched Slurm job may keep its status before it counts as stale. |
| `DEUCALION_MLFLOW_TRACKING_URI` | `file:/data/mlflow/mlruns` | MLflow tracking URI passed to Slurm jobs. |

### Job images

| Setting | Default | Description |
| --- | --- | --- |
| `JOB_IMAGE_REPOSITORY` | project default | Docker Hub repository of job images. A submission's `image_tag` is a tag in this repository. |
| `DEFAULT_JOB_IMAGE` | project default | Image name recorded for jobs that store no image. Jobs submitted through the Batuta API use `JOB_IMAGE_REPOSITORY` and their tag, `latest` when the submission has none. |
| `JOB_SIF_REPOSITORY` | project default | Docker Hub repository of Singularity images for the Slurm worker. |
| `UNION_IMAGE_TAG_SUFFIX` | `-union-blackwell` | Suffix added to the image tag of cloud jobs. |
| `JETSON_IMAGE_TAG_SUFFIX` | `-jetson-r35.3.1` | Suffix added to the image tag of Jetson jobs. |
| `JOB_IMAGE_TAGS_LIMIT` | `50` | Number of tags returned by the image catalogue. |
| `JOB_IMAGE_CATALOG_TTL_SECONDS` | `120` | Seconds the image catalogue is cached. |
| `JOB_IMAGE_CATALOG_TIMEOUT_SECONDS` | `10` | Timeout for Docker Hub catalogue requests. |
| `CONTAINER_NAME_PREFIX` | `opeva_job` | Prefix of job container names. |

### Experiment tracking

| Setting | Default | Description |
| --- | --- | --- |
| `MLFLOW_TRACKING_URI` | unset | MLflow tracking URI passed to Docker and cloud jobs as `MLFLOW_TRACKING_URI`. |
| `MLFLOW_UI_BASE_URL` | unset | MLflow web address passed to jobs and used for run links. |

### E-mail notifications

The Job Orchestrator publishes e-mail requests to a RabbitMQ queue. A separate mail service, not part of Batuta, sends them. The quickstart turns notifications off.

| Setting | Default | Description |
| --- | --- | --- |
| `JOB_EMAIL_NOTIFICATIONS_ENABLED` | `true` | Turns notifications on or off. |
| `JOB_EMAIL_RABBITMQ_HOST` | `rabbitmq` | Broker host. |
| `JOB_EMAIL_RABBITMQ_PORT` | `5672` | Broker port. |
| `JOB_EMAIL_RABBITMQ_QUEUE` | `email_requests` | Queue name. |
| `JOB_EMAIL_RABBITMQ_USERNAME` | unset | Broker user. |
| `JOB_EMAIL_RABBITMQ_PASSWORD` | unset | Broker password. Keep it in a private environment file. |
| `JOB_EMAIL_RABBITMQ_VHOST` | `/` | Broker virtual host. |
| `JOB_EMAIL_RABBITMQ_SOCKET_TIMEOUT_SECONDS` | `2.0` | Broker connection timeout. |
| `JOB_EMAIL_REPLY_TO` | unset | Reply-to address of notification e-mails. |
| `JOB_EMAIL_SUBJECT_PREFIX` | `[Batuta]` | Subject prefix. |
| `JOB_EMAIL_NOTIFY_STATUSES` | `queued`, `dispatched`, `running`, `stop_requested`, `finished`, `failed`, `stopped`, `canceled` | Job states that trigger an e-mail, as a JSON list or a comma-separated list. |
| `JOB_EMAIL_SUBMITTER_EMAILS` | `{}` | Map from submitter name, case-insensitive, to e-mail address. Submitters that are already e-mail addresses need no entry. |
| `JOB_EMAIL_SUBMITTER_NAMES` | `{}` | Map from submitter name to the display name shown in e-mails. |
| `UI_BASE_URL` | unset | Base address of a web interface for job links in e-mails. Unset sends e-mails without links. |
| `UI_LINK_NETWORK_NOTICE` | unset | Text added next to those links, for example to say that they work only on the lab network. |

The Job Orchestrator repository contains an `.env.example` file with neutral values for the deployment-specific settings.

## Worker Agent

### Common settings

| Setting | Default | Description |
| --- | --- | --- |
| `OPEVA_SERVER` | `http://localhost:8011` | Job Orchestrator address as seen from inside the agent container. |
| `WORKER_ID` | the host name, `local` in `docker-compose.local.yml`, `deucalion` in `docker-compose.deucalion.yml` | Unique worker ID. It must be in `AVAILABLE_HOSTS`. |
| `WORKER_EXECUTOR` | `docker` | `docker`, `union` or `deucalion`. |
| `OPEVA_SHARED_DIR` | `/opt/opeva_shared_data`, `/mnt/opeva_shared` in both Compose files | Shared data folder inside the agent container. |
| `WORKER_IMAGE` | project default | Fallback job image for Docker jobs when a dispatch names none. In `docker-compose.deucalion.yml` the same name sets the agent image instead. |
| `WORKER_MAX_ACTIVE_JOBS` | `1`, or `3` for the Slurm executor | Jobs the worker runs at once. The Slurm executor also reads `DEUCALION_MAX_ACTIVE_JOBS`. |
| `POLL_INTERVAL` | `5` | Seconds between requests for new work. |
| `WORKER_HEARTBEAT_INTERVAL` | `30` | Seconds between heartbeats. |
| `STATUS_POLL_INTERVAL` | `10` | Seconds between checks for stop requests. `0` turns the checks off. |
| `WORKER_EXIT_AFTER_JOB` | `false` | Exit after the next job finishes. Sending `SIGUSR1` to the process has the same effect. |
| `LOG_LEVEL` | `INFO` | Agent log level. |

### Docker executor

| Setting | Default | Description |
| --- | --- | --- |
| `WORKER_ENABLE_GPU` | `false` | Request GPUs for job containers. |
| `WORKER_REQUIRE_GPU` | `false` | Fail the job instead of falling back to the CPU when no GPU can be allocated. |
| `WORKER_REMAP_DATA_VOLUME` | `false`, `true` in `docker-compose.local.yml` | Replace the host side of the dispatched `/data` mount with `OPEVA_SHARED_DIR`. |
| `WORKER_DOCKER_PULL_POLICY` | `always` | `always`, `if-not-present` or `never`. |
| `WORKER_DOCKER_ORPHAN_CLEANUP` | `1` | Remove stopped job containers left behind by this worker. |
| `WORKER_DOCKER_ORPHAN_CLEANUP_INTERVAL_SECONDS` | `30` | Seconds between those clean-ups. |
| `WORKER_DOCKER_PRUNE_OLD_JOB_IMAGES` | `0` | Remove older tags of the same job image repository before pulling a new one. |

`docker-compose.local.yml` passes only these agent settings: `OPEVA_SERVER`, `WORKER_ID`, `WORKER_EXECUTOR`, `WORKER_ENABLE_GPU`, `WORKER_REQUIRE_GPU`, `WORKER_REMAP_DATA_VOLUME`, `OPEVA_SHARED_DIR`, `POLL_INTERVAL`, `WORKER_HEARTBEAT_INTERVAL`, `STATUS_POLL_INTERVAL`, `LOG_LEVEL` and `WORKER_IMAGE` (from `WORKER_JOB_IMAGE`). Set any other agent setting through a Compose override file. `docker-compose.deucalion.yml` passes `OPEVA_SERVER`, `WORKER_ID`, `OPEVA_SHARED_DIR`, the polling and heartbeat intervals, `LOG_LEVEL`, `DEUCALION_MAX_ACTIVE_JOBS` and the SSH, image, polling, timeout and Slurm default settings of the Slurm executor. The others, such as `DEUCALION_MODULES` or the dataset copy settings, also need a Compose override file.

`docker-compose.local.yml` also reads these variables, which are not agent settings.

| Variable | Default | Description |
| --- | --- | --- |
| `WORKER_AGENT_IMAGE` | project default | Agent image to run. |
| `WORKER_CONTAINER_NAME` | `worker-agent-local` | Name of the agent container. |
| `WORKER_JOB_IMAGE` | project default | Passed to the agent as `WORKER_IMAGE`. |
| `LOCAL_SHARED_DIR` | `/mnt/opeva_shared` | Shared data folder on the host, mounted at `OPEVA_SHARED_DIR`. |

### Union executor

| Setting | Default | Description |
| --- | --- | --- |
| `UNION_AUTH_MODE` | `api_key` | `api_key` or `device_flow`. |
| `FLYTE_API_KEY_FILE` | `/run/secrets/union_api_key` | API key file, used in `api_key` mode. |
| `UNION_ENDPOINT` | `dns:///union.example.org` | Union API endpoint. |
| `UNION_ORG` | `example-org` | Union organization. |
| `UNION_PROJECT` | `batuta-example` | Union project. |
| `UNION_DOMAIN` | `development` | Union domain. |
| `UNION_RUNNER_IMAGE` | project default | Image of the remote runner, built from `Dockerfile.union`. |
| `UNION_OBJECT_STORE_CA_FILE` | unset | Certificate authority for object storage traffic. |
| `UNION_CONTROL_PLANE_CA_FILE` | unset | Certificate authority for the Union API endpoint. |
| `UNION_RUNNER_CPU` | `1` | CPU request of the runner container. |
| `UNION_RUNNER_MEMORY` | `2Gi` | Memory request of the runner container. |
| `UNION_JOB_CPU` | `4` | CPU request of the job container. |
| `UNION_JOB_MEMORY` | `16Gi` | Memory request of the job container. |
| `UNION_GPU_COUNT` | `1` | GPUs for the job container. |
| `UNION_SETUP_TIMEOUT_SECONDS` | `3600` | Time allowed for the remote setup phase before the job starts. |
| `UNION_RUN_TIMEOUT_SECONDS` | `2592000` | Time allowed for a remote run (30 days). |
| `UNION_GRACEFUL_STOP_TIMEOUT_SECONDS` | `120` | Time a remote run gets to stop on request. |
| `UNION_ARTIFACT_URL_TTL_SECONDS` | `3600` | Lifetime of signed transfer URLs, at most 604800. |
| `UNION_ARTIFACT_REFRESH_ATTEMPTS` | `6` | Attempts to refresh an expired signed URL. |
| `UNION_SIGNER_LOG_GRACE_SECONDS` | `30` | Log grace period passed to the remote runner, at most 120. |
| `UNION_POLL_INTERVAL_SECONDS` | `10` | Seconds between checks of a remote run. |
| `UNION_STATUS_UPDATE_INTERVAL_SECONDS` | `30` | Seconds between status updates to the Job Orchestrator. |
| `UNION_UNREACHABLE_GRACE_SECONDS` | `900` | Time after which an unreachable Union service is reported as down instead of degraded. |
| `UNION_RETRY_MAX_BACKOFF_SECONDS` | `60` | Longest wait between retries. |
| `UNION_AUTH_VERIFY_INTERVAL_SECONDS` | `300` | Seconds between checks that the login is still valid. |
| `UNION_MAX_CONCURRENT_RECOVERIES` | `1` | Result transfers that may run at once. |
| `UNION_RECOVERY_MIN_FREE_GIB` | `20` | Free space, in GiB, kept on the shared folder during a result transfer. |
| `UNION_RECOVERY_UNKNOWN_SIZE_MULTIPLIER` | `4` | Space estimate factor when the uncompressed result size is unknown. |
| `UNION_RECOVERY_RETRY_INTERVAL_SECONDS` | `60` | Seconds between retries of a failed result transfer. |

### Slurm executor

| Setting | Default | Description |
| --- | --- | --- |
| `DEUCALION_SSH_HOST` | none | Login node of the cluster. |
| `DEUCALION_SSH_USER` | none | SSH user. |
| `DEUCALION_SSH_PORT` | `22` | SSH port. |
| `DEUCALION_SSH_KEY_PATH` | `/etc/opeva/deucalion/id_ed25519` in Compose | Private key inside the container. |
| `DEUCALION_SSH_KNOWN_HOSTS` | `/etc/opeva/deucalion/known_hosts` in Compose | `known_hosts` file inside the container. |
| `DEUCALION_REMOTE_ROOT` | `/scratch/batuta`, required in Compose | Remote root folder for runs, datasets and the image cache. |
| `DEUCALION_SLURM_ACCOUNT_CPU` | none | Account for CPU jobs. When empty, Slurm uses the user's default account. |
| `DEUCALION_SLURM_ACCOUNT_GPU` | none | Account for GPU jobs. |
| `DEUCALION_SLURM_PARTITION_CPU` | none, `normal-x86` when `WORKER_ID` is `deucalion` | Partition for CPU jobs. |
| `DEUCALION_SLURM_PARTITION_GPU` | none, `normal-a100-80` when `WORKER_ID` is `deucalion` | Partition for GPU jobs. |
| `DEUCALION_SLURM_TIME` | `04:00:00` | Default time limit. |
| `DEUCALION_SLURM_CPUS_PER_TASK` | `4` | Default CPUs per task. |
| `DEUCALION_SLURM_MEM_GB` | `16` | Default memory in GB. |
| `DEUCALION_SLURM_GPUS` | `0` | Default GPUs. `0` means a CPU job. |
| `DEUCALION_MODULES` | none | Environment modules that the batch script loads with `module load`. |
| `DEUCALION_SIF_REGISTRY` | `docker.io` | Registry of the Singularity images. |
| `DEUCALION_SIF_REPOSITORY` | project default | Repository of the Singularity images. Match `JOB_SIF_REPOSITORY`. |
| `DEUCALION_SIF_REMOTE_CACHE_DIR` | `<remote root>/images/cache` | Image cache on the cluster. |
| `DEUCALION_SIF_LOCAL_CACHE_DIR` | `/tmp/opeva_sif_artifacts` | Local download cache of the worker. |
| `DEUCALION_SIF_PATH` | none | Fixed image path. Normally the worker derives the path from the image tag. |
| `DEUCALION_SIF_IMAGE` and `DEUCALION_SIF_VERSION` | none | Image to rebuild the Singularity file from when it is missing. |
| `DEUCALION_SIF_COMMAND_MODE` | `run` | Singularity mode, `run` or `exec`. |
| `DEUCALION_CONTAINER_WORKDIR` | `/app` | Working folder inside the Singularity container. |
| `DEUCALION_SIF_PULL_TIMEOUT_SECONDS` | `1800` | Timeout of each image download. |
| `DEUCALION_SIF_PULL_RETRIES` | `3` | Download attempts. |
| `DEUCALION_SIF_PULL_RETRY_BACKOFF` | `5` | Base wait between download attempts, in seconds. |
| `DEUCALION_SIF_LOCK_WAIT_TIMEOUT_SECONDS` | `900` | Longest wait for the cache lock of an image tag. |
| `DEUCALION_SIF_LOCK_POLL_INTERVAL` | `2` | Seconds between lock checks. |
| `DEUCALION_SIF_LOCK_STALE_SECONDS` | `1800` | Age after which a lock is treated as stale and removed. |
| `DEUCALION_DATASET_SYNC_MODE` | `always` | `always` copies datasets again for each job. `exists` skips datasets already on the cluster. |
| `DEUCALION_DATASET_COPY_RETRIES` | `3` | Dataset copy attempts. |
| `DEUCALION_DATASET_COPY_RETRY_BACKOFF` | `2.0` | Base wait between dataset copy attempts, in seconds. |
| `DEUCALION_DATASET_COPY_TIMEOUT_SECONDS` | `1800` | Timeout of a folder copy. |
| `DEUCALION_ARTIFACT_COPY_RETRIES` | `3` | Result copy attempts. |
| `DEUCALION_ARTIFACT_COPY_RETRY_BACKOFF` | `0.5` | Base wait between result copy attempts, in seconds. |
| `DEUCALION_POLL_INTERVAL` | `10` | Seconds between Slurm state checks. |
| `DEUCALION_SYNC_INTERVAL` | `15` | Seconds between log copies. |
| `DEUCALION_PREFLIGHT_STATUS_UPDATE_INTERVAL` | `20` | Seconds between status updates while a job is being prepared. |
| `DEUCALION_UNREACHABLE_GRACE_SECONDS` | `900` | Time SSH may stay unreachable before the job fails. |
| `DEUCALION_UNKNOWN_STATE_TIMEOUT_SECONDS` | `300` | Time a job may stay in the Slurm state `UNKNOWN` before it fails. |
| `DEUCALION_BUDGET_REFRESH_INTERVAL_SECONDS` | `3600` | Seconds between reads of the cluster's `billing` output for the heartbeat. |
| `DEUCALION_SYNC_MLFLOW_RUN` | `1` | Copy the job's MLflow run back to the shared folder. |
| `DEUCALION_MLFLOW_LOCAL_MLRUNS_DIR` | `<shared folder>/mlflow/mlruns` | Where those MLflow runs are copied. |
| `DEUCALION_RELAX_LOCAL_PERMISSIONS` | `1` | Make copied files readable by other users of the shared folder. |

`docker-compose.deucalion.yml` also reads `WORKER_IMAGE` (the agent image), `DEUCALION_SSH_KEY_PATH_HOST` and `DEUCALION_SSH_KNOWN_HOSTS_HOST` (the key and `known_hosts` files on the host) and `LOCAL_SHARED_DIR`.

### Laptop helper script

`scripts/local_worker.sh` reads these variables from `.local-worker.env` or the environment. It passes `WORKER_ID`, `OPEVA_SERVER`, the image, GPU and polling settings, `LOG_LEVEL` and the mount point to `docker-compose.local.yml`, which forwards them to the agent as described under [Docker executor](#docker-executor).

| Variable | Default | Description |
| --- | --- | --- |
| `LOCAL_WORKER_ENV_FILE` | `<checkout>/.local-worker.env` | Settings file. |
| `NFS_SERVER` | none, required | NFS server of the shared data folder. |
| `NFS_EXPORT` | `/opt/opeva_shared_data` | Export path on the server. |
| `MOUNT_POINT` | `/mnt/opeva_shared` | Local mount point. It is also the default of `OPEVA_SHARED_DIR`. |
| `NFS_MOUNT_OPTS` | `vers=4.1,proto=tcp,port=2049` | Mount options. |
| `WORKER_ID` | `<host name>-local` | Worker ID. |
| `WORKER_REMAP_DATA_VOLUME` | `true` | As in the Docker executor. |
| `WORKER_CONTAINER_NAME` | `job-worker-<WORKER_ID>` | Agent container name. |
| `SHUTDOWN_TIMEOUT` | `120` | Seconds `stop` waits for the active job. |
| `LEAVE_MOUNT` | `0` | Set to `1` to keep the folder mounted after `stop`. |
| `PULL_BEFORE_START` | `0` | Set to `1` to pull images before `start`. |
| `VPN_CONNECTION` | none | NetworkManager VPN profile name. Empty skips the VPN. |
| `VPN_REQUIRED` | `1` | Set to `0` to skip the VPN. |
| `VPN_WATCHDOG` | `1` | Set to `0` to turn off the VPN and NFS watchdog. |
| `VPN_CHECK_INTERVAL` | `30` | Seconds between watchdog checks. |
| `VPN_CONNECT_TIMEOUT` | `60` | Seconds allowed to bring the VPN up. |
| `VPN_TARGET` | `NFS_SERVER` | Address used for route checks. |
| `NFS_CHECK_TIMEOUT` | `5` | Seconds allowed for the watchdog's NFS check. |

The script commands are `start` (or `serve`), `stop` (with `--force` to kill the active job), `restart`, `status`, `logs`, `mount`, `umount` and `vpn`.

## Quickstart, console and MCP server

`python3 quickstart.py init` writes these values to `.env`. Compose reads them.

| Variable | Description |
| --- | --- |
| `COMPOSE_PROJECT_NAME` | Random project name, also used as the image and container prefix. |
| `BATUTA_WORKER_ID` | Worker ID of the quickstart worker. |
| `BATUTA_DATA_DIR` | Shared data folder, `.local/data`. |
| `BATUTA_PORT` | API port on the loopback address, `18011` by default. |
| `BATUTA_DB_PASSWORD` | Generated PostgreSQL password. |
| `BATUTA_TOKEN` | Generated execution token of the `demo` client. |
| `BATUTA_CONSOLE_USER` | User and group that run the web console container, set to the user who ran `init`. |
| `BATUTA_ORCHESTRATOR_SOURCE` and `BATUTA_WORKER_SOURCE` | Pinned component sources, copied from `versions.env`. |

The web console also reads `BATUTA_CONSOLE_PORT` (default `18080`) and `BATUTA_CONSOLE_NAMESPACE` (default `demo`) from `.env`. `python3 quickstart.py enable-inputs` adds the input root and `BATUTA_CONSOLE_USER` to a quickstart created before local dataset folders existed. The MCP server reads `BATUTA_URL`, `BATUTA_TOKEN` and `BATUTA_DOWNLOAD_DIR`, as described on the [MCP client](mcp.md) page. The Job Orchestrator's command-line client reads `EXECUTION_URL` and `EXECUTION_TOKEN`.
