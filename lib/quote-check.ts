// The free quote check. Someone types in a quote they already made and sees what it leaves them, whether the
// tax is right, what holdback does to the cheque, and which usual parts are not on their list.
// Everything is arithmetic on their own numbers. It never says what they should charge.
import { templateTakeoff } from '@/components/marketing/quote-math';
import { getTemplate } from '@/components/marketing/job-templates';
import { cents } from './billing-math';
import { salesTax } from './costbook';
import { HOLDBACK_RULES, markupForMargin } from './money-tools';

export interface QuoteCheckInput {
  province: string;
  trade: 'electrical' | 'plumbing' | 'hvac' | 'carpentry';
  /** What the materials cost them. */
  materials: number;
  hours: number;
  /** What one hour of labour costs them, wage and payroll costs together. */
  hourCost: number;
  /** Price on the quote before tax. */
  price: number;
  /** Tax on the quote, in dollars. */
  tax: number;
  wantMarginPct: number;
}

export interface Finding {
  id: 'price' | 'labour' | 'margin' | 'tax' | 'holdback';
  level: 'fix' | 'check' | 'ok';
  title: string;
  detail: string;
}

const fmt = (n: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(n).replace('CA', '');
const one = (n: number) => `${Math.round(n * 10) / 10}%`;

export function checkQuote(i: QuoteCheckInput) {
  const labour = cents(i.hours * i.hourCost);
  const cost = cents(i.materials + labour);
  const left = cents(i.price - cost);
  const marginPct = i.price > 0 ? (left / i.price) * 100 : 0;
  const want = Math.min(Math.max(i.wantMarginPct, 0), 95);
  const priceNeeded = cents(cost * (1 + markupForMargin(want) / 100));
  const rate = salesTax(i.province, { trade: i.trade });
  const taxDue = cents((i.price * rate.total) / 100);
  const taxGap = cents(i.tax - taxDue);
  const rule = HOLDBACK_RULES.find((r) => r.province === i.province);
  const findings: Finding[] = [];

  if (i.price <= 0) {
    findings.push({ id: 'price', level: 'check', title: 'Add the price on your quote', detail: 'The check needs the price before tax.' });
    return { labour, cost, left, marginPct, priceNeeded, taxDue, taxGap, findings };
  }
  if (i.hours <= 0) findings.push({ id: 'labour', level: 'check', title: 'No labour hours', detail: 'Add the hours, even if you do the work yourself. Your own time is a cost of the job.' });

  if (left < 0) findings.push({ id: 'margin', level: 'fix', title: `This quote loses ${fmt(-left)}`, detail: `Materials and labour cost ${fmt(cost)} and the price is ${fmt(i.price)}, before any overhead.` });
  else if (marginPct + 0.05 < want)
    findings.push({ id: 'margin', level: 'fix', title: `${fmt(cents(priceNeeded - i.price))} short of the margin you want`, detail: `The job leaves ${fmt(left)}, which is ${one(marginPct)} of the price. A ${one(want)} margin needs a price of ${fmt(priceNeeded)} before tax.` });
  else findings.push({ id: 'margin', level: 'ok', title: `Leaves ${fmt(left)}, or ${one(marginPct)}`, detail: 'That is after materials and labour. Trucks, insurance, phone and office still come out of it.' });

  const rateText = `${one(rate.total)} on ${fmt(i.price)} is ${fmt(taxDue)}`;
  if (Math.abs(taxGap) <= 0.05) findings.push({ id: 'tax', level: 'ok', title: 'Sales tax adds up', detail: `${rateText}.` });
  else
    findings.push({
      id: 'tax',
      level: 'fix',
      title: taxGap < 0 ? `Sales tax looks ${fmt(-taxGap)} low` : `Sales tax looks ${fmt(taxGap)} high`,
      detail: `${rateText}, the usual rate for this work in ${i.province}. ${taxGap < 0 ? 'You may have to pay the difference yourself.' : 'You may be charging your client too much.'} Some jobs are taxed differently, so ask your accountant if you are not sure.`,
    });

  if (rule) {
    const held = cents((i.price * rule.pct) / 100);
    const tight = left > 0 && held > left;
    findings.push({ id: 'holdback', level: 'check', title: `Holdback could keep ${fmt(held)} from you until later`, detail: `${tight ? `That is more than the ${fmt(left)} the job leaves, so you would be paying for part of it until the holdback is released. ` : ''}If the lien Act applies to this job, the client keeps ${rule.pct}%. It is released ${rule.release}.` });
  } else findings.push({ id: 'holdback', level: 'check', title: 'Check the holdback', detail: 'We have not read the lien Act for this province, so look at your contract for the percentage and when it is released.' });

  return { labour, cost, left, marginPct, priceNeeded, taxDue, taxGap, findings };
}

/** Parts that go by many names, grouped the way a contractor would list them. */
const PART_GROUPS: { id: string; label: string; codes: RegExp; words: RegExp }[] = [
  { id: 'panel', label: 'Panel or loadcentre', codes: /^PANEL/, words: /panel|load ?cent/i },
  { id: 'meter', label: 'Meter socket', codes: /^METER/, words: /meter (socket|base)|\bmeter\b/i },
  { id: 'breakers', label: 'Breakers', codes: /^BKR/, words: /breaker|\bbkr|afci/i },
  { id: 'wire', label: 'Wire or cable', codes: /^(NMD90|CU-RW90)/, words: /wire|cable|nmd|rw90|romex|lo?omex|teck/i },
  { id: 'ground', label: 'Ground wire and rods', codes: /^(CU-BARE|GROUND)/, words: /ground/i },
  { id: 'conduit', label: 'Conduit', codes: /^EMT-\d/, words: /emt|conduit|\bpipe\b/i },
  { id: 'fittings', label: 'Connectors and fittings', codes: /^EMT-CONN/, words: /connector|\bconn\b|fitting|coupling/i },
  { id: 'boxes', label: 'Boxes', codes: /^BOX/, words: /\bbox/i },
  { id: 'devices', label: 'Switches and receptacles', codes: /^(REC|SW)-/, words: /switch|dimmer|recept|outlet|\bplugs?\b/i },
  { id: 'plates', label: 'Cover plates', codes: /^PLATE/, words: /plate|cover/i },
  { id: 'charger', label: 'EV charger', codes: /^EVSE/, words: /charger|evse/i },
  { id: 'lights', label: 'Pot lights', codes: /^POT/, words: /pot ?light|recess|\bled\b|fixture|lights?\b/i },
  { id: 'disconnect', label: 'Disconnect', codes: /^DISC/, words: /disconnect/i },
  { id: 'furnace', label: 'Furnace', codes: /^FURNACE/, words: /furnace/i },
  { id: 'heatpump', label: 'Heat pump', codes: /^HP-/, words: /heat ?pump/i },
  { id: 'lineset', label: 'Line set', codes: /^LINESET/, words: /line ?set/i },
  { id: 'thermostat', label: 'Thermostat', codes: /^THERMOSTAT/, words: /thermostat|t-?stat/i },
  { id: 'duct', label: 'Duct', codes: /^DUCT/, words: /duct|plenum/i },
  { id: 'waterheater', label: 'Water heater', codes: /^WH-/, words: /heater|tankless|\btank/i },
  { id: 'valve', label: 'Shut-off valve', codes: /^VALVE/, words: /valve|shut ?-?off/i },
  { id: 'copper', label: 'Water pipe', codes: /^CU-PIPE/, words: /copper|pex|\bpipe\b/i },
  { id: 'framing', label: 'Framing lumber and nails', codes: /^(LUMBER|NAILS)/, words: /lumber|2 ?x ?[46]|stud|framing/i },
  { id: 'insulation', label: 'Insulation and vapour barrier', codes: /^(INSUL|POLY)/, words: /insul|batt|poly|vapou?r/i },
  { id: 'drywall', label: 'Drywall, mud, tape and screws', codes: /^(DRYWALL|MUD|TAPE|SCREWS|CORNER)/, words: /drywall|gyproc|mud|board(ing)?\b/i },
  { id: 'paint', label: 'Primer and paint', codes: /^(PAINT|PRIMER)/, words: /paint|primer/i },
  { id: 'floor', label: 'Flooring and underlay', codes: /^(FLOOR|UNDERLAY)/, words: /floor|lvp|vinyl|laminate|carpet/i },
];
export const PART_GROUP_IDS = PART_GROUPS.map((g) => g.id) as [string, ...string[]];
export const partLabel = (id: string) => PART_GROUPS.find((g) => g.id === id)?.label;

/** Usual parts of a job like this, and which ones the pasted list does not seem to mention. */
export function usualParts(templateId: string, list: string): { id: string; label: string; seen: boolean }[] {
  const template = getTemplate(templateId);
  const codes = templateTakeoff(template, template.scale.default).flatMap((p) => p.lines.map((l) => l.code));
  return PART_GROUPS.filter((g) => codes.some((c) => g.codes.test(c ?? ''))).map((g) => ({ id: g.id, label: g.label, seen: g.words.test(list) }));
}
