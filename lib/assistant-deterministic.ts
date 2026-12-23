// Deterministic answers for the questions contractors actually ask most:
// "which of our estimates are in draft?", "price a 200 A service upgrade in
// Calgary", "what size copper for a 60 A subpanel 40 m away?".
//
// Why this exists: signed-in proof showed the provider path returning
// "assistant is busy" (Gemini quota/model failure, then Groq rate limits on a
// very large system+tool prompt) and, when it did answer, sometimes answering
// an earlier question from polluted history. These questions need no model at
// all — the tools already return the truth. Running them server-side first
// makes the answer instant, exact, and immune to provider outages. Anything
// not matched here falls through to Gemini/Groq unchanged.
//
// Only the LATEST user message is examined, so a stale earlier question can
// never be answered instead of the one just asked.
import { runAssistantTool, type AssistantToolContext } from '@/lib/assistant';
import { MODULES } from '@/lib/modules';
import { REGIONS } from '@/lib/costbook';
import { hasRank } from '@/lib/roles';
import { PROVINCES, provinceName } from '@/lib/provinces';

const money = (n: unknown) =>
  typeof n === 'number' && Number.isFinite(n)
    ? n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD' })
    : null;

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

// Extra ways people name a module, beyond its label/slug/recordLabel.
const SYNONYMS: Record<string, string[]> = {
  crm: ['clients', 'client', 'customers', 'customer'],
  estimates: ['estimates', 'estimate', 'quotes', 'quote', 'bids', 'bid'],
  proposals: ['proposals', 'proposal'],
  projects: ['projects', 'project', 'jobs', 'job'],
  invoices: ['invoices', 'invoice'],
  'change-orders': ['change orders', 'change order', 'cos'],
  tasks: ['tasks', 'task', 'to dos', 'todos'],
  employees: ['employees', 'employee', 'crew members', 'staff'],
  vendors: ['vendors', 'vendor', 'suppliers', 'supplier'],
  'purchase-orders': ['purchase orders', 'purchase order', 'pos'],
  receivables: ['receivables', 'receivable', 'money owed to us', 'owed to us'],
  payables: ['payables', 'payable', 'bills we owe', 'bills'],
  'punch-list': ['punch list', 'punch items', 'punch item', 'deficiencies list'],
  'tool-crib': ['tools', 'tool crib'],
  'crew-schedule': ['crew schedule', 'schedule'],
  timecards: ['timecards', 'timecard', 'time cards'],
  rfis: ['rfis', 'rfi'],
  rfq: ['rfqs', 'rfq'],
  rfp: ['bid opportunities', 'bid opportunity', 'rfps', 'rfp'],
};

export interface RecordsIntent {
  module: string;
  label: string;
  status?: string;
}

/**
 * A records question is one that names a module the role can read AND reads
 * like a lookup of the company's own records (possessive, list/show/which/
 * how many, or a named status). "How do I write an estimate?" must NOT match.
 */
export function detectRecordsIntent(question: string, role: AssistantToolContext['role']): RecordsIntent | null {
  const q = norm(question);
  // Advice/how-to questions go to the model.
  if (/\b(how (do|should|can) (i|we|you)|what is|whats|explain|why|tips?|advice|should i)\b/.test(q) && !/\bour\b|\bmy\b/.test(q)) return null;

  let best: { slug: string; label: string; statuses: string[]; len: number } | null = null;
  for (const m of MODULES) {
    if (m.hidden || !hasRank(role, m.read)) continue;
    const names = new Set<string>([
      m.label.toLowerCase(),
      m.slug.replace(/-/g, ' '),
      ...(m.recordLabel ? [m.recordLabel.toLowerCase(), `${m.recordLabel.toLowerCase()}s`] : []),
      ...(SYNONYMS[m.slug] ?? []),
    ]);
    for (const name of names) {
      if (name.length < 3) continue;
      if (q.includes(` ${name} `) || q.includes(` ${name}s `)) {
        if (!best || name.length > best.len) best = { slug: m.slug, label: m.label, statuses: m.statuses, len: name.length };
      }
    }
  }
  if (!best) return null;

  const status = best.statuses.find((s) => q.includes(` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `));
  const lookup =
    /\b(our|my|we have|list|show|which|how many|any|open|outstanding|still|recent|latest|all)\b/.test(q) || Boolean(status);
  if (!lookup) return null;
  return { module: best.slug, label: best.label, ...(status ? { status } : {}) };
}

function formatRecords(label: string, status: string | undefined, data: any): string {
  const records: any[] = Array.isArray(data?.records) ? data.records : [];
  const total = typeof data?.total_matching === 'number' ? data.total_matching : records.length;
  const scope = status ? `${label} with status “${status}”` : label;
  if (!records.length) return `You have no ${scope.toLowerCase()} right now.`;
  const lines = records.map((r) => {
    const bits = [r.status, money(r.total_amount ?? r.amount ?? r.contract_value ?? r.price), r.client_name, r.project_name, r.due_date ?? r.bid_due]
      .filter(Boolean)
      .join(' · ');
    return `- **${r.title ?? 'Untitled'}**${bits ? ` — ${bits}` : ''}`;
  });
  const more = total > records.length ? `\n\nShowing ${records.length} of ${total}.` : '';
  return `You have **${total}** ${scope.toLowerCase()}:\n\n${lines.join('\n')}${more}`;
}

function regionFromQuestion(question: string): string | undefined {
  const q = norm(question);
  // Longest region name first so "Calgary" beats "Alberta"-style province rows.
  const sorted = [...REGIONS].sort((a, b) => b.name.length - a.name.length);
  return sorted.find((r) => q.includes(` ${r.name.toLowerCase()} `))?.code;
}

async function serviceUpgradeAnswer(tc: AssistantToolContext, question: string): Promise<string | null> {
  const q = question.toLowerCase();
  if (!/\b(price|cost|quote|how much|budget)\b/.test(q)) return null;
  if (!/\b(service upgrade|service change|panel upgrade|panel change|loadcentre|load center)\b/.test(q)) return null;
  const amps = Number(/(\d{2,3})\s*a\b/.exec(q)?.[1] ?? 200);
  const region = regionFromQuestion(question);
  const [costs, labour] = await Promise.all([
    runAssistantTool(tc, 'lookup_costs', { query: `${amps} A loadcentre`, trade: 'electrical', limit: 5, ...(region ? { region } : {}) }),
    runAssistantTool(tc, 'labour_rates', { labour_class: 'electrician' }),
  ]);
  if (costs.isError) return null; // e.g. role cannot see costs — let the model explain
  const data = JSON.parse(costs.content);
  // Only an item that actually is the requested size: pricing a 400 A upgrade
  // off a 200 A loadcentre (or a 2x4 LED panel that matched "panel") would be
  // an invented budget. No exact-size item -> let the provider explain.
  const item = (data.items ?? []).find(
    (i: any) => i.unitCost > 0 && (i.code === `PANEL-${amps}A` || new RegExp(`^loadcentre ${amps} a\\b`, 'i').test(i.description ?? ''))
  );
  if (!item) return null;
  const rates = labour.isError ? null : JSON.parse(labour.content);
  const hours = typeof item.labourHoursPerUnit === 'number' ? item.labourHoursPerUnit : null;
  const chargeOut = rates?.chargeOutRatePerHour;
  const labourCost = hours && typeof chargeOut === 'number' ? hours * chargeOut : null;
  const subtotal = item.unitCost + (labourCost ?? 0);
  const tax = data.salesTax;
  const taxLine = tax && typeof tax.total === 'number' ? `\n- Tax (${tax.province}): ${tax.total}% on top — ${tax.note ?? 'confirm how it applies to this contract.'}` : '';
  return [
    `Budget price for a **${amps} A service/panel upgrade${region ? ` in ${data.region}` : ''}** (before tax):`,
    ``,
    `- ${item.description}: **${money(item.unitCost)}** (${item.priceSource} price${item.asOf ? `, dated ${item.asOf}` : ''}; ${item.source})`,
    hours && labourCost
      ? `- Labour: ${hours} h × ${money(chargeOut)}/h charge-out = **${money(labourCost)}**`
      : `- Labour: not included — no labour hours on file for this item.`,
    `- **Subtotal: ${money(subtotal)}**${taxLine}`,
    ``,
    `This is a starting budget from the cost book, not a quote. It does not include the permit, utility disconnect/reconnect or meter-base work, service conductors/mast, grounding upgrades, drywall repair, or extra branch-circuit breakers beyond the loadcentre. Confirm the existing service size, utility requirements and current supplier pricing before quoting.`,
  ].join('\n');
}

async function voltageDropAnswer(tc: AssistantToolContext, question: string): Promise<string | null> {
  const q = question.toLowerCase();
  if (!/\b(what size|wire size|conductor size|voltage drop|size (copper|aluminum|aluminium|wire|conductor))\b/.test(q)) return null;
  const amps = Number(/(\d+(?:\.\d+)?)\s*a\b/.exec(q)?.[1]);
  const lengthM = /(\d+(?:\.\d+)?)\s*(m|metres?|meters?)\b/.exec(q);
  const lengthFt = /(\d+(?:\.\d+)?)\s*(ft|feet|foot)\b/.exec(q);
  if (!amps || amps > 2000 || (!lengthM && !lengthFt)) return null;
  const material = /\b(aluminum|aluminium)\b/.test(q) ? 'al' : 'cu';
  const volts = /(\d{3})\s*v\b/.exec(q)?.[1];
  // 347 V / 575 V and friends are real Canadian systems the calculator does
  // not model: assuming 120/240 V would size the conductor wrong. Same for a
  // three-phase run with no voltage. Fall through to the provider instead.
  const SYSTEMS: Record<string, string> = { '600': 'ac3-600', '480': 'ac3-480', '208': 'ac3-208', '120': 'ac1-120', '240': 'ac1-240' };
  if (volts && !SYSTEMS[volts]) return null;
  if (!volts && /\b(three[- ]phase|3[- ]phase|3ph)\b/.test(q)) return null;
  const system = volts ? SYSTEMS[volts] : 'ac1-240';
  const systemLabel: Record<string, string> = {
    'ac1-120': '120 V single-phase',
    'ac1-240': '120/240 V single-phase',
    'ac3-208': '208 V three-phase',
    'ac3-480': '480 V three-phase',
    'ac3-600': '600 V three-phase',
  };
  const baseInput = {
    system,
    material,
    length: Number((lengthM ?? lengthFt)![1]),
    lengthUnit: lengthM ? 'm' : 'ft',
    load: amps,
    circuit: /\bsubpanel|feeder|panel\b/.test(q) ? 'feeder' : 'branch',
  };
  const probe = await runAssistantTool(tc, 'run_calculator', {
    id: 'voltage-drop',
    input: { ...baseInput, size: '12' },
  });
  if (probe.isError) return null;
  const probeData = JSON.parse(probe.content);
  // The probe run only finds the smallest passing size. Its own detail
  // (drop, Pass/Fail, takeoff) describes the 12 AWG probe size, so showing
  // it under a headline naming a different size contradicts itself.
  // Re-run at the recommended size (or the largest size when none passes)
  // and present only that run, so headline, detail and takeoff all agree.
  const recommended: string | null = probeData.values?.smallest_size ?? null;
  const checkedSize = recommended ?? '500';
  const out = await runAssistantTool(tc, 'run_calculator', {
    id: 'voltage-drop',
    input: { ...baseInput, size: checkedSize },
  });
  if (out.isError) return null;
  const data = JSON.parse(out.content);
  const summary: any[] = Array.isArray(data.summary) ? data.summary : [];
  const smallest = summary.find((s) => /smallest size/i.test(s.label))?.value;
  const sizeLabel = /^\d{3}$/.test(checkedSize) ? `${checkedSize} kcmil` : `${checkedSize} AWG`;
  const lines = [
    `- Size checked: **${sizeLabel}**`,
    ...summary.map((s) => `- ${s.label}: **${s.value}**`),
  ];
  const takeoff = data.takeoff?.lines ?? data.takeoff;
  const priced = Array.isArray(takeoff)
    ? takeoff.filter((l: any) => l.materialUnitCost > 0).map((l: any) => `- ${l.description}: ${l.quantity} ${l.unit} × ${money(l.materialUnitCost)}`)
    : [];
  return [
    `For a **${amps} A ${material === 'cu' ? 'copper' : 'aluminum'} run, ${(lengthM ?? lengthFt)![0]} one way**, assuming a ${systemLabel[system]} ${baseInput.circuit} (tell me if that is wrong):`,
    ``,
    ...(smallest ? [`**Smallest size that keeps voltage drop within the limit: ${smallest}**`, ``] : []),
    ...lines,
    ...(priced.length ? [``, `Priced takeoff at ${sizeLabel}:`, ...priced] : []),
    ...(data.warnings?.length ? [``, ...data.warnings.map((w: string) => `- ${w}`)] : []),
    ``,
    `Voltage drop is only half the check — the conductor still has to pass ampacity/termination rules for the actual installation method. Confirm against the CEC as adopted in your province and with the AHJ.`,
  ].join('\n');
}

async function labourAnswer(tc: AssistantToolContext, question: string): Promise<string | null> {
  const q = question.toLowerCase();
  if (!/\b(burdened|charge[- ]out|labour rate|labor rate|hourly rate)\b/.test(q)) return null;
  const cls = /\bplumb/.test(q) ? 'plumber' : /\bhvac|refrigeration/.test(q) ? 'hvac_mechanic' : /\bcarpent/.test(q) ? 'carpenter' : /\bapprentice/.test(q) ? 'apprentice_electrician' : 'electrician';
  // "rate for a journeyperson electrician in Ontario" must answer Ontario,
  // not silently substitute the company's province.
  const asked = PROVINCES.find((prov) => norm(question).includes(` ${prov.name.toLowerCase()} `) || new RegExp(`\\b${prov.code}\\b`).test(question));
  const out = await runAssistantTool(tc, 'labour_rates', { labour_class: cls, ...(asked ? { province: asked.code } : {}), ...( /\bunion\b/.test(q) ? { shop: 'union' } : {}) });
  if (out.isError) return null;
  const d = JSON.parse(out.content);
  const cost = typeof d.cost === 'number' ? d.cost : d.cost?.total;
  return [
    `Labour rates for **${cls.replace(/_/g, ' ')}** in ${provinceName(d.province)} (${d.province}, ${d.assumptions?.shop ?? 'open'} shop):`,
    ``,
    ...(money(cost) ? [`- Burdened cost per paid hour: **${money(cost)}**`] : []),
    `- Suggested charge-out rate: **${money(d.chargeOutRatePerHour)}/h**`,
    `- Assumptions: ${d.assumptions?.utilizationPct}% utilization, ${d.assumptions?.overheadPct}% overhead, ${d.assumptions?.profitPct}% profit.`,
    ``,
    d.note ?? '',
  ].filter(Boolean).join('\n');
}

/**
 * Answer the latest question deterministically, or return null to use the
 * provider. Never throws: a tool failure falls through to the model, except
 * records, where the honest deterministic error beats a model guess.
 */
export async function deterministicAnswer(tc: AssistantToolContext, question: string): Promise<string | null> {
  try {
    const intent = detectRecordsIntent(question, tc.role);
    if (intent) {
      const out = await runAssistantTool(tc, 'search_company_records', {
        module: intent.module,
        ...(intent.status ? { status: intent.status } : {}),
        limit: 25,
      });
      if (out.isError) return `I could not load your ${intent.label.toLowerCase()} just now. Open the ${intent.label} page to see them, or ask again in a minute.`;
      return formatRecords(intent.label, intent.status, JSON.parse(out.content));
    }
    return (await serviceUpgradeAnswer(tc, question)) ?? (await voltageDropAnswer(tc, question)) ?? (await labourAnswer(tc, question));
  } catch (err) {
    console.error('Deterministic assistant answer failed', err);
    return null;
  }
}
