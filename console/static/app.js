"use strict";

const byId = (id) => document.getElementById(id);
const viewButtons = [...document.querySelectorAll("[data-view]")];
const table = byId("jobs-table");
const dialog = byId("launch-dialog");
const outputDialog = byId("output-dialog");
const outputButtons = [...document.querySelectorAll("[data-output]")];
const inputRefs = byId("input-refs");
const statusFilter = byId("job-status");
const helloConfig = { message: "hello" };
const form = byId("launch-form");
const target = byId("target");
const terminal = new Set(["finished", "failed", "canceled", "stopped"]);
const reportsProgress = new Set(["running", "recovering", "stop_requested"]);
const progressBatchSize = 8;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

let settings;
let configPreviewJob;
let outputJob;
let pendingJobFocus;
let progressCursor = 0;
let refreshingProgress = false;
const progressByJob = new Map();
const progressCells = new Map();
let lastRequest;
let refreshingWorkspace = false;
const renderSignatures = {};
let workerSignature;
const workspace = { jobs: [], queue: [], hosts: { hosts: {} } };
const errors = {};

function show(id, text, isError = false) {
  const element = byId(id);
  if (element.textContent !== text) element.textContent = text;
  element.hidden = !text;
  element.classList.toggle("error", isError);
}

async function api(path, body) {
  const options = { signal: AbortSignal.timeout(18000) };
  if (body !== undefined) {
    options.method = "POST";
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`/api/${path}`, options);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.detail ?? `Request failed (${response.status}).`);
  }
  return response.json();
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function statusText(status) {
  const label = (status || "unknown").replaceAll("_", " ");
  return label[0].toUpperCase() + label.slice(1);
}

function setStatus(node, status) {
  const state = status || "unknown";
  node.className = "status";
  if (/^[a-z_]+$/.test(state)) node.classList.add(state);
  node.textContent = statusText(state);
}

function timestamp(value) {
  if (!value) return "—";
  const date = new Date(typeof value === "number" ? value * 1000 : value);
  return Number.isNaN(date.valueOf()) ? "—" : dateFormat.format(date);
}

function jobName(row) {
  return row.job_name || row.job_info?.job_name || row.job_meta?.job_name || row.job_id;
}

function destination(entry) {
  return entry.preferred_host || entry.target_host || entry.target_worker_profile || "Automatic";
}

function changed(key, model) {
  const signature = JSON.stringify(model);
  if (renderSignatures[key] === signature) return false;
  renderSignatures[key] = signature;
  return true;
}

function duration(seconds) {
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded}s`;
  if (rounded < 3600) return `${Math.floor(rounded / 60)}m ${rounded % 60}s`;
  return `${Math.floor(rounded / 3600)}h ${Math.floor(rounded / 60) % 60}m`;
}

function makeJobCell(area) {
  const cell = element("td", undefined, `job-${area}`);
  cell.setAttribute("role", "cell");
  return cell;
}

function jobRow(job) {
  const row = element("tr");
  row.dataset.jobId = job.id;
  row.tabIndex = -1;
  row.setAttribute("role", "row");
  const name = makeJobCell("name");
  name.append(element("strong", job.name), element("code", job.id, "row-note"),
    element("small", timestamp(job.submittedAt), "job-submitted"));

  const stateCell = makeJobCell("state");
  const state = element("span");
  setStatus(state, job.status);
  if (typeof job.error === "string") state.title = job.error;
  stateCell.append(state);
  if (Number.isFinite(job.runSeconds)) stateCell.append(element("small", duration(job.runSeconds), "job-duration"));

  const progress = makeJobCell("progress");
  const label = element("span", "", "row-percent");
  const bar = element("progress");
  bar.max = 100;
  bar.setAttribute("aria-label", `Progress for ${job.name}`);
  const note = element("small", "", "row-progress-note");
  progress.append(label, bar, note);
  progressCells.set(job.id, { label, bar, note, status: job.status });
  paintProgress(job.id);

  const host = makeJobCell("worker");
  host.append(element("span", job.worker || "—"));
  if (job.imageTag) host.append(element("small", `Tag ${job.imageTag}`, "job-image"));

  const actions = makeJobCell("actions");
  const commands = element("div", undefined, "row-actions");
  if (job.hasConfig) {
    commands.append(rowAction(job, "Config", () => {
      location.hash = "configs";
      showView();
      previewConfig(job);
    }));
  }
  commands.append(rowAction(job, "Logs", () => openOutputs(job, "logs")),
    rowAction(job, "Artifacts", () => openOutputs(job, "artifacts")));
  actions.append(commands);
  row.append(name, stateCell, progress, host, actions);
  return row;
}

function rowAction(job, label, action) {
  const button = element("button", label, "text-button");
  button.type = "button";
  button.dataset.jobAction = label;
  button.setAttribute("aria-label", `${label} for ${job.name}`);
  button.addEventListener("click", action);
  return button;
}

function jobSummary(job) {
  const info = job.job_info;
  const meta = job.job_meta;
  return {
    id: job.job_id,
    name: jobName(job),
    status: job.status,
    submittedAt: job.submitted_at,
    runSeconds: job.run_duration_seconds,
    worker: meta?.worker_id || info?.target_host || meta?.target_host || info?.target_worker_profile,
    imageTag: meta?.dispatched_image_tag || info?.image_tag,
    hasConfig: info?.resolved_config_available,
    error: info?.details?.error || meta?.details?.error,
  };
}

function renderJobs(jobs) {
  const statuses = [...new Set(jobs.map((job) => job.status))].filter(Boolean).sort();
  if (changed("statuses", statuses)) {
    const selected = statusFilter.value;
    statusFilter.replaceChildren(new Option("All statuses", ""), ...statuses.map((status) =>
      new Option(statusText(status), status)));
    statusFilter.value = statuses.includes(selected) ? selected : "";
  }
  const query = byId("job-search").value.trim().toLowerCase();
  const summaries = jobs.map(jobSummary).filter((job) => (
    (job.name.toLowerCase().includes(query) || job.id.includes(query)) &&
    (!statusFilter.value || job.status === statusFilter.value)
  ));
  show("job-count", errors.jobs ? "" : `${summaries.length} ${summaries.length === 1 ? "job" : "jobs"}`);
  const empty = jobs.length ? "No jobs match your filters." : "No jobs submitted yet.";
  show("jobs-message", errors.jobs || (!summaries.length ? empty : ""), Boolean(errors.jobs));
  table.hidden = summaries.length === 0;
  if (!changed("jobs", summaries)) return;

  const focused = document.activeElement;
  const focusedRow = focused?.closest("tr")?.dataset.jobId;
  const action = focused?.dataset.jobAction;
  progressCells.clear();
  const rows = summaries.map(jobRow);
  table.tBodies[0].replaceChildren(...rows);
  const addedRow = rows.find((row) => row.dataset.jobId === pendingJobFocus);
  if (addedRow) {
    addedRow.focus({ preventScroll: true });
    pendingJobFocus = undefined;
    return;
  }
  const restoredRow = rows.find((row) => row.dataset.jobId === focusedRow);
  const restoredAction = [...(restoredRow?.querySelectorAll("[data-job-action]") ?? [])]
    .find((button) => button.dataset.jobAction === action);
  (restoredAction ?? restoredRow)?.focus({ preventScroll: true });
}

function renderList(id, messageId, error, empty, rows, item) {
  const list = byId(id);
  show(messageId, error || (!rows.length ? empty : ""), Boolean(error));
  list.hidden = rows.length === 0;
  if (changed(id, rows)) list.replaceChildren(...rows.map(item));
}

function renderSidebar(jobs) {
  const hosts = Object.entries(workspace.hosts.hosts).map(([id, host]) => ({
    id, online: host.online, executor: host.info?.executor, active: host.info?.active_job_count ?? host.running ?? 0,
  }));
  show("workers-count", errors.hosts || !hosts.length ? "" : `${hosts.filter((host) => host.online).length} online`);
  renderList("worker-list", "workers-message", errors.hosts, "No workers registered.", hosts, (host) => {
    const row = element("li");
    const worker = element("div", undefined, "side-copy");
    worker.append(element("strong", host.id), element("small",
      [host.executor, `${host.active} active`].filter(Boolean).join(" · ")));
    const status = element("span");
    setStatus(status, host.online ? "online" : "offline");
    row.append(worker, status);
    return row;
  });

  const names = new Map(jobs.map((job) => [job.job_id, jobName(job)]));
  const queue = workspace.queue.map((entry) => ({
    job_id: entry.job_id, job_name: names.get(entry.job_id), status: "queued",
    destination: destination(entry), enqueuedAt: entry.enqueued_at,
  }));
  show("queue-count", errors.queue ? "" : String(queue.length));
  renderList("queue-list", "queue-message", errors.queue, "The queue is empty.", queue, (job) => {
    const row = element("li");
    const content = element("div", undefined, "side-copy");
    const button = element("button", jobName(job), "job-link");
    button.type = "button";
    button.addEventListener("click", () => openOutputs({ id: job.job_id, name: jobName(job), status: job.status }, "logs"));
    content.append(button, element("small", `${job.destination} · ${timestamp(job.enqueuedAt)}`));
    row.append(content);
    return row;
  });
}

function actionButton(label, action) {
  const button = element("button", label, "button secondary compact");
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function renderDatasets(jobs) {
  const snapshots = new Map();
  for (const job of jobs) {
    const inputs = job.job_info?.execution?.inputs ?? job.job_meta?.execution?.inputs ?? [];
    for (const { name, sha256 } of inputs) {
      snapshots.set(name, { name, sha256 });
    }
  }

  renderList("dataset-list", "datasets-message", errors.jobs, "Datasets appear here after a job uses a registered input.",
    [...snapshots.values()], (snapshot) => {
      const row = element("li");
      const content = element("div");
      content.append(element("code", snapshot.name), element("small", `SHA-256 · ${snapshot.sha256}`));
      row.append(content, actionButton("Use in job", () => useRegisteredInput(snapshot)));
      return row;
    });
}

function artifactURL(id, path) {
  return `/api/artifacts/${id}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

async function previewConfig(config) {
  configPreviewJob = config;
  const url = artifactURL(config.id, "config.resolved.yaml");
  byId("config-detail-title").textContent = config.name;
  byId("config-download").href = url;
  byId("config-detail").hidden = false;
  show("config-preview", "");
  show("config-preview-message", "Loading configuration…");
  byId("config-detail-title").focus();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
    if (!response.ok) throw new Error(`Configuration unavailable (${response.status}).`);
    const yaml = await response.text();
    if (configPreviewJob !== config) return;
    show("config-preview", yaml);
    show("config-preview-message", "");
  } catch (error) {
    if (configPreviewJob === config) show("config-preview-message", error.message, true);
  }
}

function renderConfigs(jobs) {
  const configs = jobs.filter((job) => job.job_info?.resolved_config_available).map((job) => ({
    id: job.job_id, name: jobName(job), submittedAt: job.submitted_at,
  }));
  renderList("config-list", "configs-message", errors.jobs, "Resolved configurations appear here after a job is submitted.",
    configs, (config) => {
      const row = element("li");
      const content = element("div");
      content.append(element("strong", config.name), element("small", `${config.id.slice(0, 8)} · ${timestamp(config.submittedAt)}`));
      row.append(content, actionButton("View YAML", () => previewConfig(config)));
      return row;
    });
}

function renderWorkspace() {
  const jobs = [...workspace.jobs].sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at));
  renderJobs(jobs);
  renderSidebar(jobs);
  renderDatasets(jobs);
  renderConfigs(jobs);
}

function updateTargets() {
  const workers = Object.entries(workspace.hosts.hosts);
  const signature = JSON.stringify(workers.map(([id, host]) => [id, host.online]));
  if (signature === workerSignature) return;
  workerSignature = signature;
  const selected = target.value;
  const known = new Map(workers.map(([id, host]) => [id, host.online ? "" : " (offline)"]));
  for (const id of [settings.hello_worker, selected.startsWith("host:") ? selected.slice(5) : ""]) {
    if (id && !known.has(id)) known.set(id, " (unconfirmed)");
  }
  target.querySelector("optgroup")?.remove();
  if (known.size) {
    const group = element("optgroup");
    group.label = "Workers";
    for (const [id, label] of known) {
      const option = element("option", id + label);
      option.value = `host:${id}`;
      group.append(option);
    }
    target.append(group);
  }
  target.value = selected;
}

function loadExample() {
  byId("job-name").value = "Hello Batuta";
  byId("image-tag").value = "1";
  byId("config").value = JSON.stringify(helloConfig, null, 2);
  target.value = settings.hello_worker ? `host:${settings.hello_worker}` : "";
  inputRefs.value = "";
  byId("job-inputs").open = false;
  show("submission-message", "");
}

function openJob() {
  show("submission-message", "");
  if (!dialog.open) dialog.showModal();
}

function loadCustomJob(name, config) {
  byId("job-name").value = name;
  byId("image-tag").value = "";
  target.value = "";
  byId("config").value = JSON.stringify(config, null, 2);
  inputRefs.value = "";
  byId("job-inputs").open = false;
  openJob();
}

function useRegisteredInput(snapshot) {
  loadCustomJob("", {});
  if (snapshot) inputRefs.value = JSON.stringify([snapshot], null, 2);
  byId("job-inputs").open = true;
  inputRefs.focus();
}

async function importConfig(input) {
  const [file] = input.files;
  input.value = "";
  if (!file) return;
  show("import-message", "");
  try {
    if (file.size > 1024 * 1024) throw new Error("Choose a JSON file smaller than 1 MiB.");
    const config = JSON.parse(await file.text());
    if (!config || Array.isArray(config) || typeof config !== "object") {
      throw new Error("The configuration must be a JSON object.");
    }
    loadCustomJob(file.name.replace(/\.json$/i, "").slice(0, 160), config);
  } catch (error) {
    show("import-message", error.message, true);
  }
}

async function refreshWorkspace() {
  if (refreshingWorkspace) return;
  refreshingWorkspace = true;
  try {
    if (!settings) {
      settings = await api("settings");
      updateTargets();
      loadExample();
      for (const id of ["new-job", "use-input", "use-example", "import-config"]) byId(id).disabled = false;
    }
    await Promise.all(Object.keys(workspace).map(async (key) => {
      try {
        workspace[key] = await api(key);
        delete errors[key];
      } catch (error) {
        errors[key] = error.message;
      }
    }));
    const connection = byId("connection");
    const offline = Object.keys(errors).length > 0;
    show("connection", offline ? "Orchestrator requests failed" : "Orchestrator connected");
    connection.classList.toggle("offline", offline);
    connection.classList.toggle("online", !offline);
    updateTargets();
    renderWorkspace();
    refreshProgress();
    refreshOutputs();
  } catch (error) {
    show("connection", "Console unavailable");
    show("jobs-message", error.message, true);
  } finally {
    refreshingWorkspace = false;
  }
}

function progressSample(payload) {
  const reported = payload.eta?.progress_percent ?? payload.progress_pct ?? payload.progress_percent;
  const progress = payload.progress;
  const generic = payload.percent ?? payload.completion ?? progress?.percent ?? progress?.value ?? progress;
  const value = Number.isFinite(reported) ? reported : (
    Number.isFinite(generic) ? (generic <= 1 ? generic * 100 : generic) : null
  );
  return {
    percent: value === null ? null : Math.max(0, Math.min(100, value)),
    message: payload.message || (typeof progress === "string" && progress !== "No updates yet." ? progress : ""),
    eta: payload.eta_seconds ?? payload.eta?.eta_seconds,
  };
}

function paintProgress(id) {
  const cell = progressCells.get(id);
  if (!cell) return;
  const sample = progressByJob.get(id);
  const percent = cell.status === "finished" ? 100 : sample?.percent;
  cell.bar.hidden = percent == null;
  if (percent != null) cell.bar.value = percent;
  cell.label.textContent = percent == null ? "—" : `${Math.round(percent)}%`;
  const message = reportsProgress.has(cell.status) ? sample?.message : "";
  const eta = reportsProgress.has(cell.status) && Number.isFinite(sample?.eta) ? `ETA ${duration(sample.eta)}` : "";
  const note = [message, eta].filter(Boolean).join(" · ");
  cell.note.textContent = note;
  cell.note.title = note;
  cell.note.hidden = !note;
}

async function refreshProgress() {
  if (refreshingProgress || errors.jobs) return;
  const jobs = workspace.jobs.filter((job) => reportsProgress.has(job.status));
  if (!jobs.length) return;
  const start = progressCursor % jobs.length;
  const batch = [...jobs.slice(start), ...jobs.slice(0, start)].slice(0, progressBatchSize);
  progressCursor = (start + batch.length) % jobs.length;
  refreshingProgress = true;
  try {
    await Promise.allSettled(batch.map(async ({ job_id: id }) => {
      const sample = progressSample(await api(`progress/${id}`));
      progressByJob.set(id, sample);
      paintProgress(id);
    }));
  } finally {
    refreshingProgress = false;
  }
}

function openOutputs(job, view) {
  outputJob = { ...job };
  byId("output-title").textContent = job.name;
  byId("output-id").textContent = job.id;
  show("log-output", "");
  byId("artifact-list").hidden = true;
  byId("artifact-list").replaceChildren();
  outputDialog.showModal();
  showOutputView(view);
}

function showOutputView(view) {
  outputJob.view = view;
  for (const button of outputButtons) button.setAttribute("aria-pressed", String(button.dataset.output === view));
  byId("job-logs").hidden = view !== "logs";
  byId("job-artifacts").hidden = view !== "artifacts";
  if (view === "logs") {
    show("logs-message", "Loading logs…");
    loadLogs(outputJob);
  } else {
    show("artifacts-message", "Loading artifacts…");
    loadArtifacts(outputJob);
  }
}

function refreshOutputs() {
  const current = outputJob;
  if (!outputDialog.open || !current) return;
  const latest = workspace.jobs.find((job) => job.job_id === current.id)?.status ?? current.status;
  const ended = current.status !== latest && terminal.has(latest);
  current.status = latest;
  if (current.view === "logs" && (ended || !terminal.has(latest))) loadLogs(current);
  if (current.view === "artifacts" && ended) loadArtifacts(current);
}

async function loadLogs(current) {
  if (!current || current.loadingLogs) return;
  current.loadingLogs = true;
  try {
    const logs = await api(`logs-chunk/${current.id}`);
    if (current !== outputJob) return;
    show("log-output", logs.text || "");
    show("logs-message", logs.message || (logs.truncated ? "Showing recent log output." : "") ||
      (logs.text ? "" : "The log is empty."));
  } catch (error) {
    if (current === outputJob) show("logs-message", error.message, true);
  } finally {
    current.loadingLogs = false;
  }
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

async function loadArtifacts(current) {
  if (!current || current.loadingArtifacts) return;
  current.loadingArtifacts = true;
  try {
    const { files } = await api(`artifacts/${current.id}`);
    if (current !== outputJob) return;
    const list = byId("artifact-list");
    const rows = files.map((file) => {
      const link = element("a", file.path);
      link.href = artifactURL(current.id, file.path);
      link.download = "";
      const row = element("li");
      row.append(link, element("span", formatSize(file.size_bytes)));
      return row;
    });
    list.replaceChildren(...rows);
    list.hidden = rows.length === 0;
    show("artifacts-message", rows.length ? "" : "No artifacts available yet.");
  } catch (error) {
    if (current === outputJob) show("artifacts-message", error.message, true);
  } finally {
    current.loadingArtifacts = false;
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = byId("submit");
  if (submit.disabled) return;
  let config;
  try {
    config = JSON.parse(byId("config").value);
  } catch {
    show("submission-message", "Enter a valid JSON configuration.", true);
    return;
  }
  if (!config || Array.isArray(config) || typeof config !== "object") {
    show("submission-message", "The configuration must be a JSON object.", true);
    return;
  }
  const jobName = byId("job-name").value.trim();
  if (!jobName) {
    show("submission-message", "Enter a job name.", true);
    return;
  }
  let inputs;
  try {
    inputs = JSON.parse(inputRefs.value.trim() || "[]");
    if (!Array.isArray(inputs) || inputs.some((item) => !item ||
        typeof item.name !== "string" || !item.name.trim() ||
        typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.sha256))) {
      throw new Error("Invalid input references");
    }
  } catch {
    byId("job-inputs").open = true;
    inputRefs.focus();
    show("submission-message", "Dataset inputs must be a JSON array with a name and a SHA-256 for each snapshot.", true);
    return;
  }
  const payload = { job_name: jobName, config };
  if (inputs.length) payload.inputs = inputs.map(({ name, sha256 }) => ({ name, sha256 }));
  const tag = byId("image-tag").value.trim();
  if (tag) payload.image_tag = tag;
  if (target.value.startsWith("host:")) payload.target_host = target.value.slice(5);
  if (target.value.startsWith("profile:")) payload.target_worker_profile = target.value.slice(8);

  const signature = JSON.stringify(payload);
  if (lastRequest?.signature !== signature) lastRequest = { signature, key: crypto.randomUUID() };
  submit.disabled = true;
  byId("example").disabled = true;
  show("submission-message", "Submitting…");
  try {
    const job = await api("jobs", { ...payload, idempotency_key: lastRequest.key });
    lastRequest = null;
    dialog.close();
    if (location.hash && location.hash !== "#jobs") location.hash = "jobs";
    showView();
    show("job-notification", `Submitted ${job.job_name || jobName}.`);
    pendingJobFocus = job.job_id;
    byId("job-search").value = "";
    statusFilter.value = "";
    refreshWorkspace();
  } catch (error) {
    show("submission-message", error.message, true);
  } finally {
    submit.disabled = false;
    byId("example").disabled = false;
  }
});

function showView() {
  const requested = location.hash.slice(1);
  const selected = ["jobs", "datasets", "configs"].includes(requested) ? requested : "jobs";
  for (const link of viewButtons) {
    const active = link.dataset.view === selected;
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
    byId(`${link.dataset.view}-view`).hidden = !active;
  }
}

window.addEventListener("hashchange", showView);
byId("job-search").addEventListener("input", renderWorkspace);
statusFilter.addEventListener("change", renderWorkspace);
byId("new-job").addEventListener("click", openJob);
byId("close-job").addEventListener("click", () => dialog.close());
byId("example").addEventListener("click", loadExample);
byId("use-example").addEventListener("click", () => {
  loadExample();
  openJob();
});
byId("use-input").addEventListener("click", () => useRegisteredInput());
byId("import-config").addEventListener("change", (event) => importConfig(event.currentTarget));
byId("close-output").addEventListener("click", () => outputDialog.close());
outputButtons.forEach((button) => button.addEventListener("click", () => showOutputView(button.dataset.output)));
showView();
refreshWorkspace();
setInterval(() => {
  if (document.hidden) return;
  refreshWorkspace();
}, 2500);
