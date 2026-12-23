// n8n blueprint templates (docs/n8n/templates): import-ready, inactive, dry-run only, no secrets.
// These guard the repo copies only; live n8n is never touched by tests.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = 'docs/n8n/templates';
const FILES = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

type Node = {
  name: string;
  type: string;
  parameters: Record<string, unknown>;
  credentials?: Record<string, { id: unknown; name: string }>;
};
type Workflow = {
  name: string;
  active?: boolean;
  nodes: Node[];
  connections: Record<string, { main: { node: string }[][] }>;
  settings: { timezone?: string };
};

const load = (file: string) => {
  const raw = readFileSync(`${DIR}/${file}`, 'utf8');
  return { raw, wf: JSON.parse(raw) as Workflow };
};
const setting = (wf: Workflow, name: string) =>
  (wf.nodes.find((n) => n.name === 'Settings')!.parameters.assignments as {
    assignments: { name: string; value: unknown }[];
  }).assignments.find((a) => a.name === name)?.value;

describe('n8n blueprint templates', () => {
  it('ships the four blueprints', () => {
    expect(FILES).toEqual([
      '01-outreach-dry-run-seed-gate-scoreboard.json',
      '02-vendor-price-sync-dry-run.json',
      '03-alerts-digest-trigger.json',
      '04-error-notification.json',
    ]);
  });

  it.each(FILES)('%s parses, imports inactive, and defaults to dry run', (file) => {
    const { wf } = load(file);
    expect(wf.name).toMatch(/^ScopeIron Blueprint:/);
    expect(wf.active).not.toBe(true);
    expect(wf.settings.timezone).toBe('America/Regina');
    expect(setting(wf, 'dryRun')).toBe(true);
    // No node body or setting may pre-arm a live run.
    expect(JSON.stringify(wf)).not.toMatch(/dryRun["']?\s*[:=]\s*false/);
    expect(wf.nodes.some((n) => n.type.endsWith('manualTrigger') || n.type.endsWith('errorTrigger'))).toBe(true);
  });

  it.each(FILES)('%s carries no secret, personal email, or phone number', (file) => {
    const { raw } = load(file);
    expect(raw).not.toMatch(/eyJ[A-Za-z0-9_-]{10}|Bearer\s+(?!(?:credential|Auth|placeholder)\b)[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9]{16}|xkeysib-|AKIA[0-9A-Z]{16}/);
    expect(raw).not.toMatch(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/);
    for (const email of raw.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []) {
      expect(email.endsWith('@scopeiron.ca'), email).toBe(true);
    }
  });

  it.each(FILES)('%s connections point at real nodes', (file) => {
    const { wf } = load(file);
    const names = new Set(wf.nodes.map((n) => n.name));
    expect(names.size).toBe(wf.nodes.length);
    for (const [from, conn] of Object.entries(wf.connections)) {
      expect(names.has(from), from).toBe(true);
      for (const branch of conn.main) for (const edge of branch) expect(names.has(edge.node), edge.node).toBe(true);
    }
  });

  it('every ScopeIron HTTP node uses the Bearer credential placeholder by name only', () => {
    for (const file of FILES) {
      const { wf } = load(file);
      for (const node of wf.nodes.filter((n) => n.type.endsWith('httpRequest'))) {
        const url = String(node.parameters.url ?? '');
        if (!url.includes('baseUrl')) continue; // supplier feed / notify URL: Kyle's own endpoint, no cron secret
        expect(node.parameters.genericAuthType, `${file}:${node.name}`).toBe('httpBearerAuth');
        expect(node.credentials?.httpBearerAuth, `${file}:${node.name}`).toEqual({
          id: null,
          name: 'ScopeIron CRON_SECRET (Bearer)',
        });
      }
    }
  });

  it('outreach blueprint previews, checks the seed gate, and reads the scoreboard — with no send node', () => {
    const { raw, wf } = load('01-outreach-dry-run-seed-gate-scoreboard.json');
    expect(raw).toContain('seedReady');
    expect(raw).toContain('scoreboard: true');
    expect(raw).toContain('seed: true');
    expect(wf.nodes.map((n) => n.name)).not.toContain('Send batch');
  });

  it('vendor blueprint caps at 500 prices and stops with no feed', () => {
    const { raw, wf } = load('02-vendor-price-sync-dry-run.json');
    expect(setting(wf, 'vendorFeedUrl')).toBe('');
    expect(raw).toContain('slice(0, 500)');
    expect(raw).toContain('/api/cron/vendor-prices');
  });

  it('digest blueprint is double-gated off (digest has no server dry-run)', () => {
    const { wf } = load('03-alerts-digest-trigger.json');
    expect(setting(wf, 'digestEnabled')).toBe(false);
    expect(wf.nodes.some((n) => String(n.parameters.url ?? '').includes('/api/cron/status'))).toBe(true);
  });

  it('error blueprint is log-only by default and forwards no payload', () => {
    const { raw, wf } = load('04-error-notification.json');
    expect(setting(wf, 'notifyEnabled')).toBe(false);
    expect(setting(wf, 'notifyUrl')).toBe('');
    expect(wf.nodes[0].type).toBe('n8n-nodes-base.errorTrigger');
    expect(raw).not.toContain('smtp');
  });

  it('runbook documents import, credential-by-name, and stop conditions without secrets', () => {
    const doc = readFileSync('docs/n8n/README.md', 'utf8');
    for (const needle of ['Import from file', 'ScopeIron CRON_SECRET (Bearer)', 'seedReady', 'Stop conditions', 'Executions']) {
      expect(doc).toContain(needle);
    }
    expect(doc).not.toMatch(/eyJ[A-Za-z0-9_-]{10}|Bearer\s+(?!(?:credential|Auth|placeholder)\b)[A-Za-z0-9_-]{16,}/);
    for (const email of doc.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []) {
      expect(email.endsWith('@scopeiron.ca'), email).toBe(true);
    }
  });
});
