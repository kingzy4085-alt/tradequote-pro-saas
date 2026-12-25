// n8n/brevo-campaign-payload.json may call Brevo only because it can't cold-email anyone: it previews by default,
// and a live run reaches the seed inboxes only. This runs the template's own node code, as n8n would, to keep it so.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scrubTag } from '@/lib/attribution';

type Node = { name: string; type: string; parameters: Record<string, unknown>; disabled?: boolean };
const workflow = JSON.parse(readFileSync('n8n/brevo-campaign-payload.json', 'utf8')) as { nodes: Node[]; connections: Record<string, { main: { node: string }[][] }>; active?: boolean };
const node = (name: string) => workflow.nodes.find((n) => n.name === name)!;
const code = (name: string) => String(node(name).parameters.jsCode);
const defaults = Object.fromEntries(
  (node('Settings').parameters.assignments as { assignments: { name: string; value: unknown }[] }).assignments.map((a) => [a.name, a.value]),
) as Record<string, unknown>;

type Item = { json: Record<string, unknown> };
function build(settings: Record<string, unknown>, recipients: Item[]): Item[] {
  const $ = () => ({ first: () => ({ json: settings }) });
  const $input = { all: () => recipients };
  return new Function('$', '$input', code('Build Brevo payloads'))($, $input) as Item[];
}
const sample = (): Item[] => new Function(code('Recipients (replace me)'))() as Item[];
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ json: { email: `bulk${i}@example.org` } }));

describe('the Brevo campaign payload template', () => {
  it('ships inactive, manual-only, and previews by default with a batch of 10', () => {
    expect(workflow.active).toBe(false);
    expect(workflow.nodes.filter((n) => /trigger/i.test(n.type)).map((n) => n.type)).toEqual(['n8n-nodes-base.manualTrigger']);
    expect(defaults).toMatchObject({ dry_run: true, test_batch_limit: 10 });
    const out = build(defaults, many(25));
    expect(out).toHaveLength(10);
    expect(out.every((i) => i.json.dry_run === true)).toBe(true);
  });

  it('sends only when dry_run is exactly false, and only through the IF on that', () => {
    for (const dry_run of ['false', 0, null, undefined, 'no']) expect(build({ ...defaults, dry_run }, many(1))[0].json.dry_run).toBe(true);
    expect(workflow.connections['Build Brevo payloads'].main[0].map((c) => c.node)).toEqual(['Live (seed inboxes only)?']);
    expect(workflow.connections['Live (seed inboxes only)?'].main[0].map((c) => c.node)).toEqual(['Send to Brevo']);
  });

  it('never builds a live payload for anyone but the seed inboxes', () => {
    const seeds = String(defaults.seed_inboxes).split(',');
    const live = build({ ...defaults, dry_run: false }, [...sample(), ...many(40)]);
    expect(live.map((i) => i.json.to).sort()).toEqual([...seeds].sort());
    expect(live[0].json.batch).toMatchObject({ skipped: { not_seed_inbox: 50 } });
    expect(() => build({ ...defaults, dry_run: false }, many(5))).toThrow(/seed_inboxes only/);
    expect(() => build({ ...defaults, dry_run: false, seed_inboxes: '' }, sample())).toThrow(/at least one address/);
  });

  it('caps a batch at 50 whatever is asked', () => {
    expect(build({ ...defaults, test_batch_limit: 10_000 }, many(80))).toHaveLength(50);
    expect(build({ ...defaults, test_batch_limit: 3 }, many(80))).toHaveLength(3);
    expect(build({ ...defaults, test_batch_limit: 'lots' }, many(80))).toHaveLength(10);
  });

  it('maps asset_url, variant_id and a UTM-tagged CTA into the Brevo payload, tagged as a smoke test', () => {
    const [first] = build({ ...defaults, variant_id: 'email_b_v1', asset_id: 'SI-B-01', asset_url: 'https://scopeiron.ca/og.png' }, [{ json: { email: 'a@example.org', first_name: 'Dana', company: 'Volt Co' } }]);
    const payload = first.json.payload as { params: Record<string, string>; tags: string[]; headers: Record<string, string>; subject?: string };
    // docs/launch-packet.md section 3.1 field names
    expect(payload.params).toMatchObject({ first_name: 'Dana', company: 'Volt Co', asset_url: 'https://scopeiron.ca/og.png', asset_id: 'si-b-01', variant_id: 'email_b_v1', utm_campaign: defaults.utm_campaign });
    expect(payload.params.unsubscribe_url).toMatch(/^mailto:|^https:/);
    // The packet's variant links carry variant_id as utm_content
    expect(Object.fromEntries(new URL(payload.params.cta_url).searchParams)).toEqual({ utm_source: 'brevo', utm_medium: 'email', utm_campaign: defaults.utm_campaign, utm_content: 'email_b_v1' });
    expect(payload.tags).toEqual([defaults.utm_campaign, 'email_b_v1', 'si-b-01', 'smoke-test']);
    expect(Object.fromEntries(new URLSearchParams(payload.headers['X-Mailin-custom']))).toEqual({ utm_campaign: defaults.utm_campaign, utm_content: 'email_b_v1', asset_id: 'si-b-01' });
    // No name: the packet's fallback greeting
    expect((build(defaults, many(1))[0].json.payload as { params: Record<string, string> }).params.first_name).toBe('there');
  });

  it('matches the launch packet Email A link by default, and uses a Brevo template when given one', () => {
    expect(build(defaults, many(1))[0].json.cta_url).toBe('https://scopeiron.ca/?utm_source=brevo&utm_medium=email&utm_campaign=scopeiron_pomelli_a_v1&utm_content=email_a_v1');
    const templated = build({ ...defaults, template_id: 42 }, many(1))[0].json.payload as Record<string, unknown>;
    expect(templated).toMatchObject({ templateId: 42 });
    expect(templated).not.toHaveProperty('htmlContent');
    expect(() => build({ ...defaults, unsubscribe_url: 'http://scopeiron.ca/u' }, many(1))).toThrow(/https/);
  });

  it('refuses what the capture side would drop, and anything but https links', () => {
    for (const bad of ['kyle@example.com', 'spring sale', '3065551234', 'https://x.test']) {
      expect(scrubTag(bad)).toBeUndefined();
      expect(() => build({ ...defaults, utm_campaign: bad }, many(1))).toThrow(/short slug/);
    }
    expect(() => build({ ...defaults, asset_url: 'http://scopeiron.ca/a.png' }, many(1))).toThrow(/https/);
    expect(() => build({ ...defaults, cta_url: 'javascript:alert(1)' }, many(1))).toThrow(/https/);
  });

  it('carries no credentials', () => {
    const text = readFileSync('n8n/brevo-campaign-payload.json', 'utf8');
    expect(text).not.toMatch(/xkeysib-|"credentials"\s*:|Bearer [A-Za-z0-9]{12}/);
  });
});
