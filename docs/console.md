# Web console

This page describes the optional web console. It covers starting the console next to the quickstart, running Hello Batuta from the browser, running your own job, working with datasets, viewing configurations, the security model and how to stop the console. It ends with a complete example that runs a YAML job with a local dataset.

The console is a small web server in `console/` that calls version 1 of the Batuta API with the quickstart's execution token. It runs as the Compose service `console` in the `console` profile.

![The Jobs view of the Batuta web console. Three finished jobs with their status, progress, worker and actions. On the right, the local Docker worker is online and the queue is empty.](images/console/console-jobs.png)

## Start the console

On a fresh checkout, create the local settings and build the quickstart images first. If you already ran the quickstart, keep your settings and rebuild the Hello image if it predates the console.

```sh
python3 quickstart.py init
docker compose build hello-image orchestrator worker
docker compose --profile console up -d --wait --build
```

Open [http://127.0.0.1:18080](http://127.0.0.1:18080). The header shows **Orchestrator connected** when the console reaches the Job Orchestrator.

## Run Hello Batuta

1. On **Jobs**, wait until the local Docker worker shows as **Online** under **Workers** on the right, above the **Queue**.
2. Select **New job**, then **Load Hello Batuta**, then **Submit job**.
3. Follow the status and progress in the job row. The example runs for about ten seconds and reports 25% while it prepares the greeting.
4. When the status reads **Finished**, use the row's **Logs** action to see the greeting and its **Artifacts** action to download `results/hello.json`. The `job_id` in the file matches the ID in the row.

![A Hello Batuta job running at 25% progress, with the message Preparing the greeting and an estimated time to finish. An earlier Hello Batuta job is listed as finished.](images/console/console-jobs-running.png)

![The output dialog of a finished Hello Batuta job. The Logs tab shows the two lines printed by the job.](images/console/console-job-logs.png)

## Run your own job

Select **New job** and fill in the launcher.

- **Configuration.** Type a JSON object, or select **Import YAML or JSON** to load a file. An imported file also sets the job name from its file name when the name field is empty or still holds the example name.
- **Image tag.** Choose a tag from the Job Orchestrator's configured repository. The field suggests tags used by earlier jobs. Leaving it blank uses the tag `latest`. In the quickstart only the tag `1` exists, so enter `1`. To run another local image in the quickstart, tag it as `<compose-project>/hello:<tag>`.
- **Destination.** Select a worker, the CPU or GPU profile, or **Automatic**, which lets the Job Orchestrator choose.
- **Dataset.** Optionally select a local dataset folder or a registered snapshot, as described in the next section.

Use an image that the selected worker can run and that accepts the Batuta job arguments described in [Run your own jobs](jobs.md). The configuration fields and the dataset format must match the job image.

![The New job dialog after importing demo-dataset.yaml. The job name, image tag 1, the destination worker, the configuration and the preselected dataset demo-dataset are filled in.](images/console/console-new-job-dataset.png)

**Queue** shows pending jobs visible to the execution client. **Jobs** shows the client's history in the configured namespace, with a search field and a status filter.

## Datasets

The console can send a dataset with a job in two ways.

**Local folders.** Unzip each dataset into its own folder under `.local/data/inputs`. For CityLearn, put `schema.json` at the root of that folder. Select the folder under **Dataset** in the launcher. On submission, the console registers the folder as an immutable snapshot and updates any top-level or `simulator` fields named `dataset_name` and `dataset_path` in the submitted configuration, so that they point to the snapshot.

**Registered snapshots.** **Datasets** lists the local folders and the snapshots that jobs in the configured namespace have used, each with its SHA-256. Select **Use in job** to attach a snapshot to a new submission. **Advanced dataset inputs** in the launcher accepts the names and SHA-256 digests of other registered snapshots.

Importing a configuration preselects a local folder, or a single registered snapshot, whose name matches its `dataset_name`.

![The Datasets view. The local folder demo-dataset is listed under Local folders, and the snapshot registered from it is listed under Registered snapshots with its SHA-256.](images/console/console-datasets.png)

A quickstart created before local dataset folders existed needs a one-time update. Run these commands while the local worker is idle.

```sh
python3 quickstart.py enable-inputs
docker compose --profile console build console
docker compose --profile console up -d --wait --no-deps --force-recreate orchestrator console
```

`enable-inputs` creates `.local/data/inputs`, gives the quickstart client the input root that `POST /inputs` requires and records the console user in `.env`.

## Configurations

Batuta ships with the **Hello Batuta** example configuration. **Configs** lists it under **Examples** and lists the resolved configuration of every job under **Resolved configurations**. Select **View YAML**, or a job row's **Config** action, to preview a resolved configuration and download it. **Import configuration** opens a local YAML or JSON file in the launcher.

![The Configs view with the Hello Batuta example and three resolved configurations. The resolved YAML of a Hello Batuta job is shown below the list.](images/console/console-configs.png)

## Security

The console server holds the `BATUTA_TOKEN` from `.env` and calls the Batuta API with it. The browser talks only to the console's own local address and never receives the token. Anyone who can reach the console can act with that execution client's permissions, so run it on a trusted local machine. Compose publishes it on the loopback address only and mounts `.local/data/inputs` read-only.

| Setting in `.env` | Default | Effect |
| --- | --- | --- |
| `BATUTA_CONSOLE_PORT` | `18080` | Local port of the console. |
| `BATUTA_CONSOLE_NAMESPACE` | `demo` | Namespace the console works in. It must be granted to the token. The quickstart grants `demo`. |
| `BATUTA_CONSOLE_USER` | written by `init`, otherwise `65534:65534` | User and group that run the console container, so that it can read your dataset folders. |

## Stop the console

Stop only the console, or take down the whole stack.

```sh
docker compose --profile console stop console
docker compose --profile console down
```

## Example: a YAML job with a local dataset

This example checks dataset registration and binding with the Hello image. With the console running, create a small dataset and a matching configuration from the repository root.

```sh
mkdir -p .local/data/inputs/demo-dataset
printf '%s\n' '{"message":"Hello from a local dataset"}' > .local/data/inputs/demo-dataset/schema.json
cat > .local/demo-dataset.yaml <<'YAML'
message: hello
dataset_name: demo-dataset
dataset_path: ./datasets/demo-dataset/schema.json
YAML
```

1. In **New job**, select **Import YAML or JSON** and open `.local/demo-dataset.yaml`. The **Dataset** field preselects `demo-dataset`.
2. Enter `1` for **Image tag** and select **Submit job**.
3. After the job finishes, open **Config** in its row. The resolved dataset name starts with `execution_`, and the path points to `schema.json` in that snapshot.
4. Open **Datasets**. It lists `demo-dataset` under **Registered snapshots**.

The Hello image ignores the dataset and writes its standard greeting to `results/hello.json`. Use a job image that reads the dataset to run a real workload against it.
