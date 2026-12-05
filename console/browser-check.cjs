/* Run against a clean quickstart started with the console profile. */
const assert = require("node:assert/strict");
const { mkdtemp, readFile, rm, writeFile } = require("node:fs/promises");
const { basename, join } = require("node:path");
const { chromium } = require("playwright");

async function check() {
  const consoleUrl = process.env.BATUTA_CONSOLE_URL || "http://127.0.0.1:18080";
  const browser = await chromium.launch();
  let fixture;
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    const pageErrors = [];
    const executionRequests = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) executionRequests.push(request);
    });

    await page.goto(consoleUrl);
    await page.getByText("Orchestrator connected", { exact: true }).waitFor();
    const logo = page.getByAltText("Batuta", { exact: true });
    assert.equal(await logo.getAttribute("src"), "/batuta-logo-maestro.png");
    assert.ok(await logo.evaluate((img) => img.naturalWidth > 0));

    const workers = page.getByRole("region", { name: "Workers", exact: true });
    await workers.getByText("Online", { exact: true }).waitFor({ timeout: 70000 });
    await page.getByText("The queue is empty.", { exact: true }).waitFor();

    await page.getByRole("button", { name: "New job", exact: true }).click();
    await page.getByRole("button", { name: "Load Hello Batuta", exact: true }).click();
    await page.getByRole("button", { name: "Submit job", exact: true }).click();
    const hello = page.getByRole("row").filter({ has: page.getByText("Hello Batuta", { exact: true }) });
    await hello.waitFor();
    const id = await hello.locator("code").innerText();
    assert.match(id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    await hello.getByText("Running", { exact: true }).waitFor({ timeout: 90000 });
    await hello.getByText("25%", { exact: true }).waitFor();
    assert.equal(await hello.getByRole("progressbar", { name: "Progress for Hello Batuta" }).getAttribute("value"), "25");
    console.log(`Observed Running and 25% progress for ${id}.`);

    await hello.getByText("Finished", { exact: true }).waitFor({ timeout: 90000 });
    await hello.getByText("100%", { exact: true }).waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await hello.getByRole("button", { name: "Logs for Hello Batuta", exact: true }).click();
    const outputs = page.getByRole("dialog", { name: "Hello Batuta", exact: true });
    await outputs.getByText("Hello from Batuta", { exact: false }).waitFor();
    await outputs.getByRole("button", { name: "Artifacts", exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      outputs.getByRole("link", { name: "results/hello.json", exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "hello.json");
    assert.equal(new URL(download.url()).pathname, `/api/artifacts/${id}/results/hello.json`);
    assert.deepEqual(JSON.parse(await readFile(await download.path(), "utf8")), { hello: "Batuta", job_id: id });
    await outputs.getByRole("button", { name: "Close", exact: true }).click();
    console.log(`Verified Finished, logs and results/hello.json for ${id}.`);

    await page.getByRole("link", { name: "Datasets", exact: true }).click();
    await page.getByText("Datasets appear here after a job uses a registered input.").waitFor();
    await page.getByRole("button", { name: "Use a registered input", exact: true }).click();
    await page.getByLabel(/^Registered snapshot references/).waitFor();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    await page.getByRole("link", { name: "Jobs", exact: true }).click();
    await hello.getByRole("button", { name: "Config for Hello Batuta", exact: true }).click();
    await page.locator("#config-preview").filter({ hasText: "message: hello" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "Download YAML", exact: true }).getAttribute("href"),
      `/api/artifacts/${id}/config.resolved.yaml`);

    fixture = await mkdtemp(".local/data/inputs/browser-check-");
    const datasetName = basename(fixture);
    await writeFile(join(fixture, "schema.json"), '{}\n');
    const configFile = {
      name: "Custom Batuta job.yaml",
      mimeType: "application/yaml",
      buffer: Buffer.from(`message: custom\nsimulator:\n  dataset_name: ${datasetName}\n  dataset_path: ./datasets/${datasetName}/schema.json\n`),
    };
    await page.getByLabel("Import configuration", { exact: true }).setInputFiles(configFile);
    await page.getByRole("dialog", { name: "New job", exact: true }).waitFor();
    assert.equal(await page.getByLabel("Job name", { exact: true }).inputValue(), "Custom Batuta job");
    await page.getByText("Batuta will register the folder", { exact: false }).waitFor();
    assert.equal(await page.getByLabel("Dataset", { exact: true }).inputValue(), `folder:${datasetName}`);
    await page.getByLabel("Image tag", { exact: true }).fill("1");
    await page.getByLabel("Destination", { exact: true }).selectOption({ label: "CPU profile" });
    const [submission] = await Promise.all([
      page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/jobs" && response.request().method() === "POST"),
      page.getByRole("button", { name: "Submit job", exact: true }).click(),
    ]);
    assert.ok(submission.ok());
    const payload = submission.request().postDataJSON();
    assert.equal(payload.config.message, "custom");
    const [snapshot] = payload.inputs;
    assert.match(snapshot.sha256, /^[a-f0-9]{64}$/);
    assert.equal(payload.config.simulator.dataset_name, snapshot.name);
    assert.equal(payload.config.simulator.dataset_path, `/data/datasets/${snapshot.name}/schema.json`);
    const custom = await submission.json();
    assert.equal(custom.job_name, "Custom Batuta job");
    assert.equal(custom.image_tag, "1");
    assert.equal(custom.target_worker_profile, "cpu");
    assert.notEqual(custom.job_id, id);
    const customRow = page.getByRole("row").filter({ hasText: custom.job_id });
    await customRow.getByText("Finished", { exact: true }).waitFor({ timeout: 90000 });
    await page.getByRole("link", { name: "Datasets", exact: true }).click();
    await page.getByRole("region", { name: "Registered snapshots" }).getByText(datasetName, { exact: true }).waitFor();
    await rm(fixture, { recursive: true, force: true });
    fixture = undefined;
    await page.getByRole("link", { name: "Configs", exact: true }).click();
    await page.getByLabel("Import configuration", { exact: true }).setInputFiles(configFile);
    await page.getByText("Batuta will attach this snapshot", { exact: false }).waitFor();
    assert.equal(await page.getByLabel("Dataset", { exact: true }).inputValue(), `snapshot:${snapshot.name}`);
    await page.getByRole("button", { name: "Close", exact: true }).click();

    assert.deepEqual(pageErrors, []);
    assert.ok(executionRequests.some((request) => request.method() === "POST"));
    for (const request of executionRequests) {
      assert.equal(new URL(request.url()).origin, new URL(consoleUrl).origin);
      assert.equal(await request.headerValue("authorization"), null);
    }
    console.log(`Verified YAML import, dataset registration, image tag and CPU profile for ${custom.job_id}.`);
  } finally {
    await browser.close();
    if (fixture) await rm(fixture, { recursive: true, force: true });
  }
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
