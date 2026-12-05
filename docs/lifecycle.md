# Job states and progress

This page explains how Batuta tracks a job from submission to its result. It covers the job states and the transitions between them, then attempts and durations, then how a job reports its progress, and finally how Batuta estimates when a running job will finish and when a queued job will start.

## Job states

![Job state diagram. A job goes from Launching to Queued, Dispatched, Setup and Running, and ends as Finished when its exit code is 0. A cloud job passes through Recovering while its results are copied back. A job whose updates stop returns from Dispatched to the queue, or fails if it was running. An operator can stop any active job, which goes through Stop requested to Stopped. A job cancelled before it starts ends as Canceled.](images/job-states.png)

| State | Meaning | Set by |
| --- | --- | --- |
| `launching` | The submission is being recorded. | Job Orchestrator |
| `queued` | The job waits for a suitable worker with a free slot. | Job Orchestrator |
| `dispatched` | A worker claimed the job and received its dispatch payload. | Job Orchestrator |
| `setup` | The worker prepares the run, for example by pulling the image or uploading inputs. | Worker Agent |
| `running` | The job's container runs. The worker repeats this state while the job is alive. | Worker Agent |
| `recovering` | A cloud run succeeded and the worker is installing its results. | Worker Agent |
| `stop_requested` | Someone asked an active job to stop. | Job Orchestrator, on request |
| `finished` | The job exited with code 0. | Worker Agent |
| `failed` | The job exited with another code, could not start, or went silent while running. | Worker Agent or Job Orchestrator |
| `stopped` | The worker stopped the job after a stop request. | Worker Agent |
| `canceled` | The job was cancelled before it started. | Job Orchestrator |

`finished`, `failed`, `stopped` and `canceled` are terminal. The status endpoint can also return `not_found` and `unknown`, which are not job states but answers about a job ID.

### Transitions

- **Normal path.** `queued`, `dispatched`, `setup`, `running`, then `finished` or `failed`.
- **Cloud jobs.** `running`, `recovering`, `finished`. A `recovering` job is never given to another worker. It waits until its worker installs the result or an operator stops it.
- **Stop.** `dispatched`, `setup`, `running` or `recovering`, then `stop_requested`, then `stopped`. Use `POST /ops/jobs/{job_id}/stop`.
- **Cancel.** `launching` or `queued`, then `canceled`. Use `POST /ops/jobs/{job_id}/cancel`.
- **Stale jobs.** When an active job's status has not been updated for `JOB_STATUS_TTL` seconds and its worker's heartbeat no longer lists it, the Job Orchestrator acts. A `dispatched` or `setup` job returns to `queued`, keeping its destination. A `running` or `stop_requested` job becomes `failed` with the error `stale_status`. [Heartbeats and recovery](concepts.md#heartbeats-and-recovery) explains the timers.

A worker report that repeats the current state is accepted. A worker report with a transition that the diagram does not show is rejected with HTTP 409.

## Attempts and durations

Each dispatch of a job is an attempt with its own number and secret token. If a job returns to the queue, the next dispatch is a new attempt, and late reports from the old one are rejected. The figure follows one job on a cloud GPU service whose first attempt is lost before it runs. The job returns to the queue, and the second attempt on the same service finishes it.

A retry does not always go to any worker. When a job's first attempt goes to a Docker worker, the job keeps each attempt's outputs in a separate folder, and its later attempts can only go to Docker workers, which support this.

![The life of one job. The job is queued and dispatched to a cloud GPU service, whose worker stops sending heartbeats before the first attempt runs. The job returns to the queue, is dispatched again to the cloud GPU service with a new attempt token, computes, copies its results back and finishes. A late report from the first attempt is rejected. Below, the durations are marked: earlier attempts, queue wait, compute, recovery and the total duration.](images/job-lifecycle.png)

`GET /jobs` reports these values for each job.

| Field | Meaning |
| --- | --- |
| `attempt_number` | Number of the current or last attempt. |
| `requeue_count` | How many times the job returned to the queue. |
| `queue_wait_seconds` | Time from entering the queue to the start of the current attempt. |
| `run_duration_seconds` | Time the current attempt has been running, or ran until its compute ended. |
| `total_duration_seconds` | Time from submission to the end, or to now for an active job. |

## Report progress

A job reports progress by writing a JSON file, `progress/progress.json`, in its job folder, under the `--base-dir` it receives. Write the file to a temporary name and rename it, so that readers never see half a file. Docker jobs write it straight to the shared data folder. Cloud and Slurm workers copy it back while the job runs.

The smallest useful file has a percentage and a message:

```json
{"progress_percent": 25, "message": "Preparing the greeting."}
```

The Job Orchestrator reads `GET /progress/{job_id}` from this file and accepts several shapes, in this order of preference.

1. **Counters.** A current value and a total, checked in this order: `global_step_current` or `global_step` with `global_step_total`, `step_current` or `step` with `step_total`, `timestep_current` or `time_step_current` with the matching total, and `episode_current` or `episode` with `episode_total`. The percentage is current divided by total. For a job with several episodes, report `global_step` and `global_step_total` across all episodes, because a pair found earlier in the list wins.
2. **A current value and a total.** `current`, `current_step`, `completed` or `completed_steps` with `total`, `total_steps` or `target`.
3. **A percentage.** `progress_percent` or `progress_pct` from 0 to 100, or `percent`, `completion` or `progress` as a number. Values of `percent`, `completion` and `progress` between 0 and 1 are read as fractions.
4. **A current value and the configuration.** A current value without a total and without a percentage. The Job Orchestrator then takes the total from the job configuration, for example `episodes` times `episode_time_steps`, or the range from `simulation_start_time_step` to `simulation_end_time_step`, at the top level or under `simulator`.

`message` is shown next to the progress bar in the web console. An optional `updated_at` timestamp is passed through.

## Time estimates

### When a running job will finish

While a job is `running` and has reported more than 0% progress, `GET /progress/{job_id}` adds an estimate of the time left. The estimate assumes that the job keeps its average pace so far:

```text
time left = time running × (100 − percent) / percent
```

The time running is `run_duration_seconds` of the current attempt. For example, a job that reached 25% after 10 minutes has about 30 minutes left. The web console shows this as `ETA` under the progress bar.

The response carries the estimate in these fields.

| Field | Meaning |
| --- | --- |
| `eta.available` | Whether an estimate exists. |
| `eta_seconds` and `estimated_finish_at` | Time left, and the expected finish as a Unix timestamp. |
| `eta.source` | Which progress fields the percentage came from. |
| `eta_confidence` | `progress_rate`, or `progress_rate_config_total` when the total came from the configuration. |
| `eta.reason` | Why there is no estimate: `job_not_running`, `progress_unavailable`, `progress_not_started` or `runtime_unavailable`. |

The estimate is only as good as the job's progress reports. A job whose pace changes, for example with a slow first episode, gets a rough estimate at first.

### When a queued job will start

`GET /queue` and `GET /jobs` add a start estimate to queued jobs, in `estimated_start_at` and `estimated_start_seconds`, with details in `queued_start_estimate`. The Job Orchestrator groups queued jobs by destination and estimates only the first job of each group.

- If the destination has a free slot and is online, the job can start now.
- If every slot is busy, the job starts when the first active job is expected to finish, using that job's time estimate.

`queued_start_estimate.reason` explains a missing estimate: `queued_behind_job` (not first in line), `host_unavailable`, `no_capacity`, `active_eta_unavailable` (a running job has no time estimate) or `target_ambiguous` (an automatic job without a single destination).
