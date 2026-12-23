// Lane CG guard: docs/health-alert-thresholds.md is a spec, not an
// implementation. These pins keep the operator health ladder from
// drifting: the BV thresholds (warning actionable >= 1, escalated over
// 24h / >= 5 / stale >= 3, systemic >= 10), 503 above clean, one
// operator email per America/Regina day, dry run that sends nothing and
// consumes no dedupe, no recipients anywhere, and no snooze. They also
// pin the cited operator surfaces on this base so a stale citation is
// loud.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DOC = readFileSync('docs/health-alert-thresholds.md', 'utf8');
const read = (p: string) => readFileSync(p, 'utf8');

describe('health alert thresholds spec: scope and gates', () => {
  it('is docs+guard only: no UI, route, migration, apply, or send claimed', () => {
    expect(DOC).toMatch(/no UI, no route, no\s+migration, and no code/i);
    expect(DOC).toMatch(/applies nothing, sends nothing/i);
    expect(DOC).toMatch(/not implemented, not applied, not deployed/i);
    expect(DOC).toMatch(/complete-build\s+checklist untouched/i);
    expect(DOC).toMatch(/support@scopeiron\.ca/);
  });

  it('states the base and that production is an older build', () => {
    expect(DOC).toMatch(/release\/v1` at `acb856d`/);
    expect(DOC).toMatch(/6d8587f/);
    expect(DOC).toMatch(/nothing below is live/i);
  });

  it('gates the queue counts on BV landing (local only, branch absent) and BI', () => {
    expect(DOC).toMatch(/Lane BV/);
    expect(DOC).toMatch(/20\/20/);
    expect(DOC).toMatch(/local\s+only/i);
    expect(DOC).toMatch(/branch is absent from the remote/i);
    expect(DOC).toMatch(/Lane BI/);
    expect(DOC).toMatch(/unavailable\/schema-missing/i);
    // BV's numbers are adopted unchanged; a change moves both docs together.
    expect(DOC).toMatch(/adopted unchanged|changes no number BV set/i);
    expect(DOC).toMatch(/actionable = uncertain \+ staleClaimed/);
  });
});

describe('cited operator surfaces still match this base', () => {
  it('status is cron-gated health with 503 when unhealthy', () => {
    const status = read('app/api/cron/status/route.ts');
    expect(status).toMatch(/requireCron/);
    expect(status).toMatch(/checkAutomationHealth/);
    expect(status).toMatch(/health\.healthy \? 200 : 503/);
    expect(DOC).toMatch(/503 when not/);
  });

  it('health today: 26h stale line, latest failures/out-of-time, once-a-day UTC dedupe', () => {
    const automation = read('lib/automation.ts');
    expect(automation).toMatch(/STALE_AFTER_MS = 26 \* 3_600_000/);
    expect(automation).toMatch(/operator-alert/);
    expect(automation).toMatch(/utcDate\(now\)/);
    expect(DOC).toMatch(/26 hours/);
    expect(DOC).toMatch(/at most once a day/i);
    expect(DOC).toMatch(/UTC date/);
  });

  it('operator address is env-only with the reply-to fallback', () => {
    expect(read('lib/env.ts')).toMatch(/OPERATOR_EMAIL \|\| process\.env\.EMAIL_REPLY_TO/);
    expect(DOC).toMatch(/OPERATOR_EMAIL/);
    expect(DOC).toMatch(/never echoed/i);
  });

  it('digest is customer-facing and never carries operator counts', () => {
    const digest = read('app/api/cron/digest/route.ts');
    expect(digest).toMatch(/runDigestJob/);
    expect(digest).toMatch(/checkAutomationHealth/);
    expect(DOC).toMatch(/customer-facing/i);
    expect(DOC).toMatch(/never\*\* go into a customer digest/i);
  });

  it('daily discards internal bodies, so alerting hangs off status', () => {
    const daily = read('app/api/cron/daily/route.ts');
    expect(daily).toContain("'/api/cron/status'");
    expect(daily).toMatch(/internalResults\[path\] = res\.status/);
    expect(DOC).toMatch(/only each path's\s+HTTP status/i);
    expect(read('vercel.json')).toMatch(/0 15 \* \* \*/);
  });

  it('member snooze and Regina zone exist where the spec cites them', () => {
    expect(read('lib/alerts.ts')).toMatch(/snoozed_until/);
    expect(read('lib/alerts.ts')).toMatch(/companyToday/);
    expect(read('lib/provinces.ts')).toMatch(/America\/Regina/);
    expect(DOC).toMatch(/America\/Regina/);
  });
});

describe('the threshold ladder', () => {
  it('warning at actionable >= 1 or any run-health problem, with 503', () => {
    expect(DOC).toMatch(/Warning \| `actionable >= 1`/);
    expect(DOC).toMatch(/over 26 hours ago/);
    expect(DOC).toMatch(/status 503; operator email once per Regina day/);
  });

  it('escalated over 24h, or actionable >= 5, or staleClaimed >= 3, or 3+ new in a day', () => {
    expect(DOC).toMatch(/oldest actionable age over 24 hours/i);
    expect(DOC).toMatch(/`actionable >= 5`/);
    expect(DOC).toMatch(/`staleClaimed >= 3`/);
    expect(DOC).toMatch(/3\+ new uncertain rows in one Regina day/);
    // Escalation never raises email frequency.
    expect(DOC).toMatch(/no per-row, per-hour, or per-escalation email/i);
  });

  it('systemic at actionable >= 10 or an unreadable counts read, never zero', () => {
    expect(DOC).toMatch(/Systemic \| `actionable >= 10`/);
    expect(DOC).toMatch(/counts read itself fails/);
    expect(DOC).toMatch(/never a zero/i);
    expect(DOC).toMatch(/pausing is an operator decision, never automatic/i);
  });

  it('calm backlog and clean keep BV semantics; precedence is systemic-first', () => {
    expect(DOC).toMatch(/failedPreAccept >= 1` with oldest over 24 hours, or `failedPreAccept >= 3`/);
    expect(DOC).toMatch(/Clean \| `actionable = 0`/);
    expect(DOC).toMatch(/systemic > escalated > warning > clean/);
    expect(DOC).toMatch(/healthy` is true exactly\s+when `level` is `clean`/);
  });

  it('boundaries are inclusive counts and strict age lines', () => {
    expect(DOC).toMatch(/thresholds are inclusive exactly as written/i);
    expect(DOC).toMatch(/`> 24` hours/);
    expect(DOC).toMatch(/`> 26` hours/);
  });

  it('daily counts ride the status payload and the operator email', () => {
    expect(DOC).toMatch(/gains `level` and `counts`/);
    expect(DOC).toMatch(/daily counts/i);
    expect(DOC).toMatch(/oldestActionableAgeHours/);
    expect(DOC).toMatch(/lastSuccessAt/);
  });
});

describe('dedupe, dry run, privacy, no snooze', () => {
  it('one operator email per Regina day, replacing the UTC key, across all signals', () => {
    expect(DOC).toMatch(/America\/Regina calendar day/);
    expect(DOC).toMatch(/18:00 Regina/);
    expect(DOC).toMatch(/at most one operator email per Regina day across \*\*all\*\* signals/i);
    expect(DOC).toMatch(/does not send a second email/i);
    expect(DOC).toMatch(/run_date` = Regina date/);
  });

  it('claim-before-send: provable failure releases, uncertain outcome keeps', () => {
    expect(DOC).toMatch(/claimed before sending/i);
    expect(DOC).toMatch(/provably failed send the claim is released/i);
    expect(DOC).toMatch(/uncertain send outcome\s+the claim is kept/i);
    expect(DOC).toMatch(/no dedupe claim consumed/i);
  });

  it('dry run sends nothing, writes no dedupe row, and previews on any value but 0/false', () => {
    expect(DOC).toMatch(/dryRun=1/);
    expect(DOC).toMatch(/wouldEmail/);
    expect(DOC).toMatch(/sends nothing, writes no dedupe row, and\s+consumes no dedupe/i);
    expect(DOC).toMatch(/any `dryRun` value but `0`\/`false` previews/i);
    expect(DOC).toMatch(/never the dry-run URL/i);
  });

  it('no recipients, company detail, or operator address anywhere in the surface', () => {
    expect(DOC).toMatch(/no recipient\s+addresses anywhere/i);
    expect(DOC).toMatch(/company ids and names/i);
    expect(DOC).toMatch(/raw provider error text/i);
    expect(DOC).toMatch(/never\*\* go into a customer digest|never go into a customer digest/i);
    // The doc itself must not carry a personal-looking address.
    const emails = DOC.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
    expect(emails).toEqual(['support@scopeiron.ca']);
  });

  it('no acknowledge/snooze/mute hides operator health; clearing is the only way back', () => {
    expect(DOC).toMatch(/no acknowledge, snooze, mute, or hide for operator health/i);
    expect(DOC).toMatch(/customer alerts\s+only/i);
    expect(DOC).toMatch(/only noise control/i);
    expect(DOC).toMatch(/returns to clean only when every condition clears/i);
  });
});

describe('proof owed', () => {
  it('proof is test-company/own-inbox, dry-run first, boundaries, Regina dedupe, cleanup', () => {
    expect(DOC).toMatch(/test\s+company and the operator's own inbox only/i);
    expect(DOC).toMatch(/dry run first/i);
    for (const boundary of ['0/1', '4/5', '9/10', '2/3']) expect(DOC).toContain(boundary);
    expect(DOC).toMatch(/across the 18:00 Regina UTC flip/);
    expect(DOC).toMatch(/grep them/);
    expect(DOC).toMatch(/wiped with the\s+rest of the proof\/test data/i);
    expect(DOC).toMatch(/checklists move only on\s+signed-in production proof/i);
  });
});
