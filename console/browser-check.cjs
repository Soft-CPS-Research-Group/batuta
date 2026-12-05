/* Run against a clean quickstart started with the console profile. */
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { chromium } = require("playwright");

async function check() {
  const consoleUrl = process.env.BATUTA_CONSOLE_URL || "http://127.0.0.1:18080";
  const browser = await chromium.launch();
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

    await page.getByRole("button", { name: "Workers", exact: true }).click();
    await page.getByRole("cell", { name: "Online", exact: true }).waitFor({ timeout: 70000 });
    await page.getByRole("button", { name: /^Queue/ }).click();
    await page.getByText("The queue is empty.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Jobs", exact: true }).click();

    await page.getByRole("button", { name: "Load Hello Batuta", exact: true }).click();
    await page.getByRole("button", { name: "Submit job", exact: true }).click();
    await page.getByText("Submitted Hello Batuta.", { exact: true }).waitFor();
    const id = await page.locator("#detail-id").innerText();
    assert.match(id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    const status = (text) => page.locator("#detail-status").filter({ hasText: new RegExp(`^${text}$`) });
    await status("Running").waitFor({ timeout: 90000 });
    await page.getByText("25%", { exact: true }).waitFor();
    console.log(`Observed Running and 25% progress for ${id}.`);

    await status("Finished").waitFor({ timeout: 90000 });
    await page.getByText("100%", { exact: true }).waitFor();
    await page.getByText("Logs", { exact: true }).click();
    await page.getByText("Hello from Batuta", { exact: false }).waitFor();
    await page.getByText("Artifacts", { exact: true }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "results/hello.json", exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), "hello.json");
    assert.equal(new URL(download.url()).pathname, `/api/artifacts/${id}/results/hello.json`);
    assert.deepEqual(JSON.parse(await readFile(await download.path(), "utf8")), { hello: "Batuta", job_id: id });
    console.log(`Verified Finished, logs and results/hello.json for ${id}.`);

    await page.getByLabel("Job name", { exact: true }).fill("Custom Batuta job");
    await page.getByLabel("Image tag", { exact: true }).fill("1");
    await page.getByLabel("Destination", { exact: true }).selectOption({ label: "CPU profile" });
    await page.getByLabel(/^Configuration/).fill('{"message":"custom"}');
    const [submission] = await Promise.all([
      page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/jobs" && response.request().method() === "POST"),
      page.getByRole("button", { name: "Submit job", exact: true }).click(),
    ]);
    assert.ok(submission.ok());
    assert.deepEqual(submission.request().postDataJSON().config, { message: "custom" });
    const custom = await submission.json();
    assert.equal(custom.job_name, "Custom Batuta job");
    assert.equal(custom.image_tag, "1");
    assert.equal(custom.target_worker_profile, "cpu");
    assert.notEqual(custom.job_id, id);
    await page.locator("#detail-id").filter({ hasText: custom.job_id }).waitFor();
    await status("Finished").waitFor({ timeout: 90000 });

    assert.deepEqual(pageErrors, []);
    assert.ok(executionRequests.some((request) => request.method() === "POST"));
    for (const request of executionRequests) {
      assert.equal(new URL(request.url()).origin, new URL(consoleUrl).origin);
      assert.equal(await request.headerValue("authorization"), null);
    }
    console.log(`Verified custom JSON, image tag and CPU profile for ${custom.job_id}.`);
  } finally {
    await browser.close();
  }
}

check().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
