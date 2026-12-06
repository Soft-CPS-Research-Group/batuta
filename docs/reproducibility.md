# Reproducibility and releases

This page explains how Batuta pins its components, which releases exist, how to reproduce an installation from a release and how to cite Batuta.

## The versions manifest

`versions.env` at the root of this repository names the exact source revision of each component.

```text
BATUTA_ORCHESTRATOR_SOURCE=https://github.com/Soft-CPS-Research-Group/job_orchestrator_agent.git#<commit>
BATUTA_WORKER_SOURCE=https://github.com/Soft-CPS-Research-Group/job_worker_agent.git#<commit>
```

`python3 quickstart.py init` copies these lines into `.env`, and `compose.yaml` builds the Job Orchestrator and the Worker Agent from them. A checkout of this repository therefore always builds the same component revisions, whatever has changed in the component repositories since.

The current manifest pins Job Orchestrator 1.6.1 and Worker Agent 0.8.4. Each component repository keeps its own release history in `docs/releases.md`.

For a multi-host installation, build the Worker Agent from the same revision on every computer, as shown in [Deploy workers](workers.md#before-you-start), or push the agent image once and refer to it by digest.

## Releases

Batuta releases are published on the [releases page](https://github.com/Soft-CPS-Research-Group/batuta/releases) of this repository.

| Release | Status | Contents |
| --- | --- | --- |
| v0.1.4 | Latest | Documentation terms: the workspace and the Batuta API, with a new architecture figure that shows Batuta as the Job Orchestrator and the Worker Agents. Same component revisions as v0.1.2. |
| v0.1.3 | Superseded | Documentation corrections: the retry example, the image tag in the architecture figure and the meaning of an experiment. Same component revisions as v0.1.2. |
| v0.1.2 | Superseded | Web console, MCP server and this documentation site. The manifest pins component revisions without a laboratory VPN default and with a 16 GB default memory for Slurm jobs. |
| v0.1.1 | Superseded | Quickstart, deployment guide and versions manifest. The Job Orchestrator test fixtures use neutral account and worker names. |
| v0.1.0 | Superseded pre-release | First packaging of the quickstart and the deployment guide. |

Each release tag `vX.Y.Z` in this repository has a matching tag `batuta-vX.Y.Z` in both component repositories, on the revisions pinned by that release's manifest. A clean GitHub Actions runner built each release, ran the quickstart and downloaded the result of the Hello Batuta job.

v0.1.2, v0.1.3 and v0.1.4 pin Job Orchestrator 1.6.1 and Worker Agent 0.8.4, the same versions as v0.1.1, at newer revisions with two small fixes. The laptop helper has no laboratory VPN default, and the Slurm executor's default memory is 16 GB in the code, as in its Compose file.

## Reproduce an installation

1. Check out the release tag, for example `git checkout v0.1.4`.
2. Follow the [quickstart](quickstart.md) from that checkout.
3. For workers on other computers, check out the Worker Agent at the commit in that release's `versions.env`, or at the tag `batuta-v0.1.4`.

The continuous integration workflow `.github/workflows/quickstart.yml` runs the same quickstart, the MCP smoke test and a browser check of the web console on every push and pull request.

## Cite Batuta

Cite the release you used, with its version and the repository address, for example:

```text
Tiago Fonseca. Batuta, version 0.1.4. SoftCPS research group, ISEP and INESC TEC.
https://github.com/Soft-CPS-Research-Group/batuta/releases/tag/v0.1.4
```

Citing the release tag, rather than the main branch, lets readers rebuild exactly the components you used.
