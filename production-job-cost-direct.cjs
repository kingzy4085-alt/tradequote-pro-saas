const { chromium } = require("playwright");

(async () => {
  const site = ["https:", "", "tradequotepro.vercel.app"].join("/");
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log("LOGIN REQUIRED");
  await page.goto(site + "/login", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 300000 });
  console.log("LOGIN: PASS");

  const result = await page.evaluate(async () => {
    const response = await fetch("/api/job-costing", {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store"
    });
    const body = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      contentType: response.headers.get("content-type"),
      body
    };
  });

  console.log("JOB COST API DIRECT TEST");
  console.log("Status: " + result.status);
  console.log("OK: " + result.ok);
  console.log("Content-Type: " + result.contentType);
  console.log("Body: " + result.body.slice(0, 4000));

  const knownError = /job_cost_rollup|could not find the function|schema cache|permission denied|internal server error|application error/i.test(result.body);
  if (result.ok && !knownError) console.log("RESULT: PASS");
  else console.log("RESULT: FAIL");

  await browser.close();
  process.exit(result.ok && !knownError ? 0 : 1);
})().catch((error) => {
  console.error("DIRECT TEST FAILED:", error.message);
  process.exit(1);
});
