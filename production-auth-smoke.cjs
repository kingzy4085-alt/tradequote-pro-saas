const { chromium } = require("playwright");

(async () => {
  const site = ["https:", "", "tradequotepro.vercel.app"].join("/");
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  const failures = [];
  const rpcResponses = [];

  page.on("console", (message) => {
    if (message.type() === "error") failures.push("CONSOLE ERROR: " + message.text());
  });

  page.on("pageerror", (error) => failures.push("PAGE ERROR: " + error.message));

  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText || "unknown";
    if (reason === "net::ERR_ABORTED") return;
    failures.push("REQUEST FAILED: " + request.method() + " " + request.url() + " | " + reason);
  });

  page.on("response", (response) => {
    const url = response.url();
    if (url.includes("job_cost_rollup") || url.includes("/api/job-costing") || url.includes("/rest/v1/rpc/")) {
      rpcResponses.push(response.status() + " " + url);
    }
    if (response.status() >= 500) failures.push("HTTP " + response.status() + ": " + url);
  });

  console.log("\nLOGIN REQUIRED\nSign in normally in the Chromium window.\nDo NOT type your password into PowerShell.\n");
  await page.goto(site + "/login", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 300000 });

  console.log("LOGIN: PASS");
  console.log("Authenticated URL: " + page.url());

  for (const route of ["/dashboard", "/", "/job-costing", "/projects"]) {
    const response = await page.goto(site + route, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(1000);
    const text = await page.locator("body").innerText();
    const knownError = /job_cost_rollup|could not find the function|schema cache|permission denied|internal server error|application error/i.test(text);
    const redirectedToLogin = page.url().includes("/login");
    console.log(route + " | HTTP " + (response ? response.status() : "UNKNOWN") + " | LOGIN_REDIRECT=" + redirectedToLogin + " | KNOWN_ERROR=" + knownError);
    if (redirectedToLogin) failures.push(route + " redirected back to login");
    if (knownError) failures.push(route + " displayed known database/application error text");
  }

  console.log("\nJOB COST / RPC RESPONSES");
  if (rpcResponses.length === 0) console.log("No matching Job Cost/RPC request observed.");
  else [...new Set(rpcResponses)].forEach((result) => console.log(result));

  console.log("\nAUTHENTICATED PRODUCTION SMOKE TEST");
  if (failures.length === 0) console.log("PASS");
  else {
    console.log("FAIL");
    [...new Set(failures)].forEach((failure) => console.log("- " + failure));
  }

  await browser.close();
  process.exit(failures.length === 0 ? 0 : 1);
})().catch((error) => {
  console.error("SMOKE TEST FAILED:", error.message);
  process.exit(1);
});
