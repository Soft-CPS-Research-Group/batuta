# Run your own jobs

This page shows how to run your own code with Batuta. It first describes what a job image receives and what it should write, then how the Job Orchestrator chooses the image, and then the Execution API calls for submitting, following and collecting a job, in the order you use them.

The example in `examples/hello` is a complete job image. Read `examples/hello/hello.py` next to this page.

## What a job image receives

A Docker worker starts the job image with the shared data folder mounted at `/data` and passes these arguments to the image's entry point.

```text
--config /data/<path to the resolved configuration> --job_id <job_id> [--base-dir /data/<attempt folder>]
```

- `--config` points to the resolved configuration of the job as a YAML file. It contains the `config` object from the submission.
- `--job_id` is the job ID that the Execution API returned.
- `--base-dir` is added when the worker keeps each attempt in its own folder, which current Docker workers do. Write all outputs under it. When it is missing, use `/data`.

The container also receives the environment variable `OPEVA_JOB_NAME`, and `MLFLOW_TRACKING_URI` and `MLFLOW_UI_BASE_URL` when the Job Orchestrator sets them.

## What a job image writes

Write outputs under `<base-dir>/jobs/<job_id>/`. The Hello Batuta example uses this layout.

```text
<base-dir>/jobs/<job_id>/
  progress/progress.json   {"progress_percent": 25, "message": "Preparing the greeting."}
  results/hello.json       the result file
```

- **Progress.** Write `progress/progress.json` with `progress_percent` and `message`. Write it to a temporary file first and rename it, so readers never see a half-written file. [Report progress](lifecycle.md#report-progress) lists the other accepted fields and explains the time estimate.
- **Results.** Write result files under `results/`. Users download them through the artifact list.
- **Logs.** Print to standard output and standard error. The worker stores the container output in the job's log file.
- **Exit code.** Exit with status 0 on success. A non-zero exit code marks the job as `failed`.

Build the image and make it available to the worker. Docker workers try to pull the image before each run. If the pull fails, they log a warning and run the local copy when one exists. Cloud and Slurm jobs need images published in the repositories described on the [cloud worker](cloud-worker.md) and [Slurm worker](slurm-worker.md) pages.

## How the image is chosen

The Job Orchestrator combines `JOB_IMAGE_REPOSITORY` with the `image_tag` of the submission. A submission without `image_tag` uses the tag `latest`. In the quickstart, the repository is `<project>/hello` and only the tag `1` exists, so always send `"image_tag": "1"` there.

`GET /job-images/versions` lists the tags of `JOB_IMAGE_REPOSITORY`. It reads them from Docker Hub, so it returns HTTP 404 for a repository that exists only locally, as in the quickstart.

## Submit, follow and collect

All paths are relative to `/api/execution/v1`. Send the execution token in the header `Authorization: Bearer <token>`.

1. **Check workers.** `GET /hosts` lists the workers, whether each is online and its capacity.
2. **Register inputs (optional).** For a dataset folder under the client's input root, send `POST /inputs` with `relative_path` and `sha256`. Use the returned name and hash in the submission. If the configuration has `dataset_name` or `dataset_path` fields, they must point to a registered input, `dataset_path` as `/data/datasets/<name>/schema.json`. The input root is the `input_root` entry of the client in the clients file. In the quickstart it is `.local/data/inputs`, and the [web console](console.md#datasets) registers folders there for you.
3. **Submit.** Send `POST /jobs` with these fields.

   | Field | Required | Meaning |
   | --- | --- | --- |
   | `namespace` | Yes | A namespace granted to the client. |
   | `idempotency_key` | Yes | 8 to 160 characters. Reuse it only to retry the same request. |
   | `config` | Yes | The resolved configuration object. |
   | `inputs` | No | A list of `{"name": ..., "sha256": ...}` references to registered inputs. |
   | `image_tag` | No | The job image tag. |
   | `target_host` or `target_worker_profile` | No | A worker ID, or `cpu` or `gpu`. Leave both out for automatic dispatch. |
   | `job_name` | No | A readable name shown in lists and logs. |
   | `deucalion_options` | No | Slurm overrides, only with the Slurm worker as `target_host`. |

   Save the returned `job_id`.

4. **Follow.** `GET /status/{job_id}` returns the state and `GET /progress/{job_id}` the latest progress. `GET /logs/{job_id}` returns the log. `GET /queue` shows the client's waiting jobs. A queued job may be waiting for a specific worker, a GPU or an image.
5. **Cancel or stop.** `POST /ops/jobs/{job_id}/cancel` cancels a job that has not started. `POST /ops/jobs/{job_id}/stop` asks an active job to stop, which moves it through `stop_requested` to `stopped`.
6. **Collect.** `GET /result/{job_id}` returns the result document. `GET /artifacts/{job_id}` lists the files present, each with its relative path, size and SHA-256. Download one with `GET /artifacts/{job_id}/{relative path}`. Rely on this list rather than assuming which files a job produced.

This example submits Hello Batuta to the quickstart with `curl`. It reads the port and token from `.env`.

```sh
. ./.env
curl -s -H "Authorization: Bearer $BATUTA_TOKEN" -H "Content-Type: application/json" \
  -d "{\"namespace\":\"demo\",\"idempotency_key\":\"hello-$(date +%s)\",\"config\":{\"message\":\"hello\"},\"target_host\":\"$BATUTA_WORKER_ID\",\"image_tag\":\"1\"}" \
  "http://127.0.0.1:$BATUTA_PORT/api/execution/v1/jobs"
```

The Job Orchestrator also ships a small command-line client, `python -m app.execution_cli`, with the commands `submit`, `inputs`, `status`, `result`, `artifacts` and `cancel`. `submit` and `inputs` read the request from a JSON file. It reads `EXECUTION_URL` and `EXECUTION_TOKEN` from the environment. The [client contract](https://github.com/Soft-CPS-Research-Group/job_orchestrator_agent/blob/15815563ea60767d0f87ebe3707579266389a201/docs/execution-boundary.md) in the Job Orchestrator repository gives the exact request formats, including the digest of an input folder.

The running Job Orchestrator also serves interactive API documentation at `/docs`.
