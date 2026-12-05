"use strict";

const byId = (id) => document.getElementById(id);
const viewButtons = [...document.querySelectorAll("[data-view]")];
const table = byId("activity-table");
const form = byId("launch-form");
const target = byId("target");
const terminal = new Set(["finished", "failed", "canceled", "stopped"]);
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

let settings;
let view = "jobs";
let detail;
let lastRequest;
let refreshingWorkspace = false;
let tableSignature;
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

function renderTable() {
  const jobs = [...workspace.jobs].sort((a, b) => (
    new Date(b.submitted_at ?? 0) - new Date(a.submitted_at ?? 0)
  ));
  const names = new Map(jobs.map((job) => [job.job_id, jobName(job)]));
  const models = {
    jobs: {
      columns: ["Job", "Status", "Submitted"],
      rows: jobs.map((job) => [jobName(job), job.status, timestamp(job.submitted_at), job.job_id]),
      empty: "No jobs submitted in this namespace.",
    },
    queue: {
      columns: ["Job", "Destination", "Queued"],
      rows: workspace.queue.map((job) => [names.get(job.job_id) || job.job_id, destination(job),
        timestamp(job.enqueued_at), job.job_id]),
      empty: "The queue is empty.",
    },
    hosts: {
      columns: ["Worker", "Status", "Executor", "Active"],
      rows: Object.entries(workspace.hosts.hosts).map(([id, host]) => [id, host.online ? "online" : "offline",
        host.info?.executor || "—", host.info?.active_job_count ?? host.running ?? 0]),
      empty: "No workers registered.",
    },
  };
  const { columns, rows, empty } = models[view];
  const message = errors[view] || (!rows.length ? empty : "");
  show("activity-message", message, Boolean(errors[view]));
  table.hidden = rows.length === 0;
  table.setAttribute("aria-label", view === "hosts" ? "Workers" : statusText(view));

  const signature = JSON.stringify([view, rows, detail?.id]);
  if (signature === tableSignature) return;
  tableSignature = signature;
  const focused = document.activeElement?.dataset.jobId;
  const header = element("tr");
  for (const column of columns) {
    const cell = element("th", column);
    cell.scope = "col";
    header.append(cell);
  }
  table.tHead.replaceChildren(header);
  const body = document.createDocumentFragment();
  let focusAfterRender;
  for (const [name, state, time, idOrCount] of rows) {
    const row = element("tr");
    const nameCell = element("td");
    const stateCell = element("td");
    if (view === "hosts") {
      nameCell.textContent = name;
    } else {
      const job = { id: idOrCount, name };
      const link = element("button", name, "job-link");
      link.type = "button";
      link.dataset.jobId = job.id;
      link.setAttribute("aria-controls", "detail-content");
      link.addEventListener("click", () => selectJob(job));
      row.classList.toggle("selected", detail?.id === job.id);
      if (focused === job.id) focusAfterRender = link;
      nameCell.append(link);
      if (name !== job.id) nameCell.append(element("span", job.id.slice(0, 8), "row-note"));
    }
    if (view === "queue") {
      stateCell.textContent = state;
    } else {
      const label = element("span");
      setStatus(label, state);
      stateCell.append(label);
    }
    row.append(nameCell, stateCell, element("td", time));
    if (view === "hosts") row.append(element("td", idOrCount));
    body.append(row);
  }
  table.tBodies[0].replaceChildren(body);
  focusAfterRender?.focus({ preventScroll: true });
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
  byId("config").value = JSON.stringify({ message: "hello" }, null, 2);
  target.value = settings.hello_worker ? `host:${settings.hello_worker}` : "";
  show("submission-message", "");
}

async function refreshWorkspace() {
  if (refreshingWorkspace) return;
  refreshingWorkspace = true;
  try {
    if (!settings) {
      settings = await api("settings");
      show("namespace", `Namespace · ${settings.namespace}`);
      updateTargets();
      loadExample();
      byId("submit").disabled = false;
      byId("example").disabled = false;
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
    show("queue-count", errors.queue ? "" : String(workspace.queue.length));
    updateTargets();
    renderTable();
  } catch (error) {
    show("connection", "Console unavailable");
    show("activity-message", error.message, true);
  } finally {
    refreshingWorkspace = false;
  }
}

function selectJob(job, initialStatus) {
  detail = job;
  byId("detail-name").textContent = job.name;
  byId("detail-id").textContent = job.id;
  byId("detail-empty").hidden = true;
  byId("detail-content").hidden = false;
  byId("detail-status").hidden = !initialStatus;
  if (initialStatus) setStatus(byId("detail-status"), initialStatus);
  byId("progress-bar").hidden = true;
  show("progress-value", "");
  show("progress-data", "");
  show("detail-error", "");
  show("progress-message", "Loading progress…");
  byId("logs").open = false;
  show("logs-message", "");
  show("log-output", "");
  byId("artifacts").open = false;
  byId("artifact-list").hidden = true;
  byId("artifact-list").replaceChildren();
  show("artifacts-message", "");
  renderTable();
  byId("inspector-title").focus();
  refreshDetail();
}

function renderProgress(payload) {
  const {
    progress, progress_pct, progress_percent, percent, completion, eta, message, eta_seconds,
    estimated_finish_at, eta_source, eta_confidence, ...metrics
  } = payload;
  const reported = eta?.progress_percent ?? progress_pct ?? progress_percent;
  const generic = percent ?? completion ?? progress?.percent ?? progress?.value ?? progress;
  const value = Number.isFinite(reported) ? reported : (
    Number.isFinite(generic) ? (generic <= 1 ? generic * 100 : generic) : null
  );
  byId("progress-bar").hidden = value === null;
  if (value !== null) byId("progress-bar").value = Math.max(0, Math.min(100, value));
  show("progress-value", value === null ? "" : `${Math.round(byId("progress-bar").value)}%`);
  show("progress-message", message || (typeof progress === "string" ? progress : ""));
  if (progress && typeof progress === "object") metrics.progress = progress;
  show("progress-data", Object.keys(metrics).length ? JSON.stringify(metrics, null, 2) : "");
}

async function refreshDetail(force = false) {
  const current = detail;
  if (!current || current.refreshing) return;
  current.refreshing = true;
  const [status, progress] = await Promise.allSettled([
    api(`status/${current.id}`), api(`progress/${current.id}`),
  ]);
  current.refreshing = false;
  if (current !== detail) return;
  const previous = current.status;
  if (status.status === "fulfilled") {
    current.status = status.value.status;
    setStatus(byId("detail-status"), current.status);
    byId("detail-status").hidden = false;
    const failure = status.value.details?.error || status.value.error;
    show("detail-error", typeof failure === "string" ? failure : "", true);
  } else {
    show("detail-error", status.reason.message, true);
  }
  if (progress.status === "fulfilled") {
    renderProgress(progress.value);
  } else {
    show("progress-message", progress.reason.message, true);
  }
  const ended = previous !== current.status && terminal.has(current.status);
  if (byId("logs").open && (force || ended || !terminal.has(current.status))) loadLogs(current);
  if (byId("artifacts").open && (force || ended)) loadArtifacts(current);
}

async function loadLogs(current) {
  if (!current || current.loadingLogs) return;
  current.loadingLogs = true;
  try {
    const logs = await api(`logs-chunk/${current.id}`);
    if (current !== detail) return;
    show("log-output", logs.text || "");
    show("logs-message", logs.message || (logs.truncated ? "Showing recent log output." : "") ||
      (logs.text ? "" : "The log is empty."));
  } catch (error) {
    if (current === detail) show("logs-message", error.message, true);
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
    if (current !== detail) return;
    const list = byId("artifact-list");
    const rows = files.map((file) => {
      const encoded = file.path.split("/").map(encodeURIComponent).join("/");
      const link = element("a", file.path);
      link.href = `/api/artifacts/${current.id}/${encoded}`;
      link.download = "";
      const row = element("li");
      row.append(link, element("span", formatSize(file.size_bytes)));
      return row;
    });
    list.replaceChildren(...rows);
    list.hidden = rows.length === 0;
    show("artifacts-message", rows.length ? "" : "No artifacts available yet.");
  } catch (error) {
    if (current === detail) show("artifacts-message", error.message, true);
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
  const payload = { job_name: jobName, config };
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
    show("submission-message", `Submitted ${job.job_name || jobName}.`);
    selectJob({ id: job.job_id, name: job.job_name || jobName }, job.status);
    refreshWorkspace();
  } catch (error) {
    show("submission-message", error.message, true);
  } finally {
    submit.disabled = false;
    byId("example").disabled = false;
  }
});

viewButtons.forEach((button) => button.addEventListener("click", () => {
  view = button.dataset.view;
  for (const option of viewButtons) option.setAttribute("aria-pressed", String(option === button));
  renderTable();
}));
byId("example").addEventListener("click", loadExample);
byId("refresh").addEventListener("click", () => {
  refreshWorkspace();
  refreshDetail(true);
});
byId("logs").addEventListener("toggle", () => {
  if (byId("logs").open && !detail?.loadingLogs) {
    show("logs-message", "Loading logs…");
    loadLogs(detail);
  }
});
byId("artifacts").addEventListener("toggle", () => {
  if (byId("artifacts").open && !detail?.loadingArtifacts) {
    show("artifacts-message", "Loading artifacts…");
    loadArtifacts(detail);
  }
});
refreshWorkspace();
setInterval(() => {
  if (document.hidden) return;
  refreshWorkspace();
  if (!terminal.has(detail?.status)) refreshDetail();
}, 2500);
