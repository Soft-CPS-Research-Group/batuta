# Web console

This page describes the optional web console. It covers starting the console next to the quickstart, running Hello Batuta from the browser, running your own job, the configuration and dataset views, the security model and how to stop the console.

The console is a small web server in `console/` that calls Execution API v1 with the quickstart's execution token. It runs as the Compose service `console` in the `console` profile.

## Start the console

On a fresh checkout, create the local settings and build the quickstart images first. If you already ran the quickstart, keep your settings and rebuild the Hello image if it predates the console.

```sh
python3 quickstart.py init
docker compose build hello-image orchestrator worker
docker compose --profile console up -d --wait --build
```

Open [http://127.0.0.1:18080](http://127.0.0.1:18080).

## Run Hello Batuta

1. On **Jobs**, wait until the local Docker worker shows as **Online** on the right, above the **Queue**.
2. Select **New job**, then **Load Hello Batuta**, then **Submit job**.
3. Follow the status and progress in the job row. The example runs for about ten seconds.
4. When the status reads **Finished**, use the row's **Logs** action to see the greeting and its **Artifacts** action to download `results/hello.json`. The `job_id` in the file matches the ID in the row.

## Run your own job

Enter a JSON configuration object, choose an image tag from the Job Orchestrator's configured repository, and select a worker or a CPU or GPU profile.

- Leaving the tag blank uses the Job Orchestrator's default image.
- **Automatic** lets the Job Orchestrator choose the destination.
- Use an image that the selected worker can run and that accepts the Batuta job arguments described in [Run your own jobs](jobs.md).

**Queue** shows pending jobs visible to the execution client. **Jobs** shows the client's history in the configured namespace.

## Configurations and datasets

Batuta ships with the **Hello Batuta** configuration. Open **Configs**, or use a job row's **Config** action, to preview or download the resolved YAML. Use **Import JSON** to open a local configuration in the launcher. Its fields and dataset format must match the job image.

**Datasets** lists the immutable input snapshots referenced by jobs in the configured namespace. Select **Use in job** to attach a snapshot to a new submission, or paste the name and SHA-256 of an existing snapshot under **Dataset inputs**. To create new snapshots, give the execution client an input root and register the folder through the Execution API, as described in [Run your own jobs](jobs.md#submit-follow-and-collect).

## Security

The console server holds the `BATUTA_TOKEN` from `.env` and calls the Execution API with it. The browser talks only to the console's own local address. Anyone who can reach the console can act with that execution client's permissions, so run it on a trusted local machine. Compose publishes it on the loopback address only.

| Setting in `.env` | Default | Effect |
| --- | --- | --- |
| `BATUTA_CONSOLE_PORT` | `18080` | Local port of the console. |
| `BATUTA_CONSOLE_NAMESPACE` | `demo` | Namespace the console works in. It must be granted to the token. The quickstart grants `demo`. |

## Stop the console

Stop only the console, or take down the whole stack.

```sh
docker compose --profile console stop console
docker compose --profile console down
```
