// Offline proof-batch manifest generator (Lane AC, 2026-12-20).
//
// Turns a saved JSON list of open lane PRs into the batch manifest that
// docs/proof-batches-2026-12-20.md runs from. Read-only and offline by
// design: it never calls GitHub, Vercel, Supabase, Brevo or Stripe, never
// reads environment variables, and prints only PR number/title/branch/head
// plus the batch each PR is proven in. PR bodies are never copied into the
// output (they can carry anything); proof steps live in the doc.
//
// Usage:
//   node scripts/proof-manifest.ts <prs.json> [--json]
//   cat prs.json | node scripts/proof-manifest.ts -
//
// Accepted input shapes (all offline fixtures / saved connector output):
//   [ { number, title, head: { ref, sha }, base: { ref }, html_url, state } ]
//   { "prs": [ ...same... ] }  or  { "pull_requests": [ ...same... ] }
// Flat { number, title, branch, head_sha, base, url } rows also work, so a
// hand-written fixture needs no GitHub nesting.
//
// Batch assignment is by PR number first (the 2026-12-20 lane map below,
// matching docs/proof-batches-2026-12-20.md), then by title keywords for
// future lanes. Anything unrecognised lands in "unassigned" and is called
// out loudly instead of being silently dropped or guessed into a batch.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export type BatchId = 'A' | 'B' | 'C' | 'D' | 'E' | 'unassigned';

export interface ProofPr {
  number: number;
  title: string;
  branch: string;
  headSha: string;
  base: string;
  url: string;
  batch: BatchId;
}

export const BATCHES: Record<Exclude<BatchId, 'unassigned'>, string> = {
  A: 'Money / controls / resources / header',
  B: 'AI / calculators / calendar / dashboard',
  C: 'People / landing / help / mobile',
  D: 'Outreach seed / transactional email / client portal',
  E: 'Security / exports / price book / observability / analytics / formatting',
};

// 2026-12-20 open lane PRs, grouped for one signed-in sitting each.
// #99 (Lane G e2e/final-run) is cross-reference only: its final full-suite
// run gates the batches, it is not itself a signed-in proof batch member.
export const PR_BATCH: Record<number, BatchId> = {
  84: 'A', 89: 'A', 91: 'A', 93: 'A', 94: 'A',
  97: 'B', 100: 'B', 102: 'B', 107: 'B',
  98: 'C', 103: 'C', 105: 'C', 106: 'C',
  101: 'D', 109: 'D', 111: 'D',
  104: 'E', 108: 'E', 110: 'E', 112: 'E', 113: 'E', 114: 'E',
};

export const CROSS_REFERENCE_ONLY: Record<number, string> = {
  99: 'Lane G e2e/final-run docs — final full suite + merge order gate; see docs/end-to-end-final-run-checklist.md on that branch',
};

const TITLE_RULES: Array<[BatchId, RegExp]> = [
  ['A', /\b(money|controls|resources|header|watermark|invoice|change order|progress billing|receivable|payable|purchase order|vendor|job costing|equipment|fleet|warehouse|maintenance|rental|hiring)\b/i],
  ['B', /\b(ai assistant|calculator|calendar|dashboard|command center|global search|alerts|estimate|proposal core)\b/i],
  ['C', /\b(people|activation|landing|seo|help|support centre|mobile|pwa|accessibility|client import|invite)\b/i],
  ['D', /\b(outreach|seed|transactional email|client portal|portal)\b/i],
  ['E', /\b(security|privacy|settings|billing guard|export|reporting|price ?book|observability|sentry|health check|analytics|scoreboard|formatting|en-ca)\b/i],
];

export function batchForPr(number: number, title: string): BatchId {
  if (PR_BATCH[number]) return PR_BATCH[number];
  for (const [batch, pattern] of TITLE_RULES) {
    if (pattern.test(title)) return batch;
  }
  return 'unassigned';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Parse saved PR JSON into manifest rows. Throws with a plain reason on bad input. */
export function parsePrs(input: unknown): { prs: ProofPr[]; crossReference: ProofPr[]; skipped: string[] } {
  let rows: unknown[] | null = null;
  if (Array.isArray(input)) rows = input;
  const wrapper = asRecord(input);
  if (!rows && wrapper) {
    for (const key of ['prs', 'pull_requests', 'pullRequests', 'items']) {
      if (Array.isArray(wrapper[key])) { rows = wrapper[key] as unknown[]; break; }
    }
  }
  if (!rows) throw new Error('input must be a JSON array of PRs, or an object with a "prs" array');

  const prs: ProofPr[] = [];
  const crossReference: ProofPr[] = [];
  const skipped: string[] = [];
  const seen = new Set<number>();

  for (const [index, raw] of rows.entries()) {
    const row = asRecord(raw);
    if (!row) { skipped.push(`row ${index + 1}: not an object`); continue; }
    const number = typeof row.number === 'number' ? row.number : Number(row.number);
    if (!Number.isInteger(number) || number <= 0) {
      skipped.push(`row ${index + 1}: missing/invalid PR number`);
      continue;
    }
    if (seen.has(number)) { skipped.push(`#${number}: duplicate row ignored`); continue; }
    seen.add(number);

    const state = text(row.state).toLowerCase();
    if (state && state !== 'open') { skipped.push(`#${number}: state "${state}", not open`); continue; }

    const head = asRecord(row.head);
    const base = asRecord(row.base);
    const title = text(row.title) || '(untitled)';
    const pr: ProofPr = {
      number,
      title,
      branch: text(head?.ref) || text(row.branch) || text(row.head_ref) || '(unknown branch)',
      headSha: (text(head?.sha) || text(row.head_sha) || text(row.headSha)).slice(0, 40),
      base: text(base?.ref) || text(row.base_ref) || (typeof row.base === 'string' ? text(row.base) : '') || '(unknown base)',
      url: text(row.html_url) || text(row.url),
      batch: batchForPr(number, title),
    };
    if (CROSS_REFERENCE_ONLY[number]) crossReference.push(pr);
    else prs.push(pr);
  }

  const byNumber = (a: ProofPr, b: ProofPr) => a.number - b.number;
  prs.sort(byNumber);
  crossReference.sort(byNumber);
  return { prs, crossReference, skipped };
}

export function renderManifest(parsed: ReturnType<typeof parsePrs>): string {
  const { prs, crossReference, skipped } = parsed;
  const lines: string[] = [
    '# Proof-batch manifest (offline, generated by scripts/proof-manifest.ts)',
    '',
    'Proof steps: docs/proof-batches-2026-12-20.md. A PR is proven only after',
    'its batch passes signed-in on scopeiron.ca production (desktop + phone',
    'screenshots). Merged in git is not proven. Nothing here was fetched live.',
    '',
  ];
  for (const batch of ['A', 'B', 'C', 'D', 'E'] as const) {
    const members = prs.filter((p) => p.batch === batch);
    lines.push(`## Batch ${batch} — ${BATCHES[batch]} (${members.length} PR${members.length === 1 ? '' : 's'})`, '');
    if (!members.length) lines.push('- (none in input)', '');
    for (const p of members) {
      lines.push(`- [ ] #${p.number} ${p.title} — \`${p.branch}\`${p.headSha ? ` @ \`${p.headSha.slice(0, 7)}\`` : ''} → base \`${p.base}\`${p.url ? ` — ${p.url}` : ''}`);
    }
    if (members.length) lines.push('');
  }
  const unassigned = prs.filter((p) => p.batch === 'unassigned');
  if (unassigned.length) {
    lines.push('## UNASSIGNED — assign a batch in the doc before proof, do not guess', '');
    for (const p of unassigned) lines.push(`- [ ] #${p.number} ${p.title} — \`${p.branch}\``);
    lines.push('');
  }
  if (crossReference.length) {
    lines.push('## Cross-reference only (not a proof batch)', '');
    for (const p of crossReference) lines.push(`- #${p.number} ${p.title} — ${CROSS_REFERENCE_ONLY[p.number]}`);
    lines.push('');
  }
  if (skipped.length) {
    lines.push('## Skipped input rows', '');
    for (const s of skipped) lines.push(`- ${s}`);
    lines.push('');
  }
  lines.push(`Total: ${prs.length} PR(s) to prove in batches A–E, ${unassigned.length} unassigned, ${crossReference.length} cross-reference.`);
  return lines.join('\n') + '\n';
}

export function run(args: string[], readInput: (path: string) => string): number {
  const json = args.includes('--json');
  const path = args.find((a) => a !== '--json');
  if (!path || args.includes('--help') || args.includes('-h')) {
    console.error('Usage: node scripts/proof-manifest.ts <prs.json | -> [--json]');
    return path ? 0 : 2;
  }
  let parsed: ReturnType<typeof parsePrs>;
  try {
    parsed = parsePrs(JSON.parse(readInput(path)));
  } catch (error) {
    console.error(`proof-manifest: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  if (json) {
    console.log(JSON.stringify({ batches: BATCHES, ...parsed }, null, 2));
  } else {
    process.stdout.write(renderManifest(parsed));
  }
  // Unassigned PRs are a stop sign for proof planning, not a silent pass.
  return parsed.prs.some((p) => p.batch === 'unassigned') ? 3 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = run(process.argv.slice(2), (path) =>
    path === '-' ? readFileSync(0, 'utf8') : readFileSync(path, 'utf8'),
  );
}
