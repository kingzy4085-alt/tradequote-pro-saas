// Document / terms template starters for estimates and proposals.
//
// These are plain-language starting points a contractor edits to fit their
// company and the job. They are NOT legal advice and they are not a contract
// review: lien, holdback, prompt-payment, consumer-protection, permit and
// code rules differ by province/territory and by municipality (the authority
// having jurisdiction, AHJ), and manufacturer warranties are separate from a
// contractor's workmanship warranty. The picker labels every starter that
// way, and each body carries a bracketed review note the contractor is meant
// to delete after editing; validation flags a leftover note before sending.
//
// Rendered text is plain text. Consumers must render it as text (React text,
// whitespace-pre-line), never as HTML: placeholder values are sanitised for
// plain text (see sanitizePlaceholderValue), not escaped for markup.

export const DOCUMENT_TEMPLATE_CATALOG_VERSION = '2026-12-20.1';

export const NOT_LEGAL_ADVICE =
  'Starting points only — not legal advice. Edit them to fit your company and the job, and have your own lawyer or trade association review your standard terms. Lien, holdback, prompt-payment, permit and code rules differ by province and municipality.';

/** Matches the company profile cap for default_terms (lib/company.ts). */
export const MAX_TERMS_CHARS = 10_000;

/** The four core trades, plus wording that fits any of them. */
export type DocumentTrade = 'electrical' | 'plumbing' | 'hvac' | 'carpentry' | 'general';

export const DOCUMENT_TRADE_LABEL: Record<DocumentTrade, string> = {
  electrical: 'Electrical',
  plumbing: 'Plumbing',
  hvac: 'HVAC',
  carpentry: 'General carpenter',
  general: 'Any trade',
};

export type DocumentTemplateKind = 'terms' | 'scope' | 'exclusions' | 'warranty' | 'payment';

export const DOCUMENT_KIND_LABEL: Record<DocumentTemplateKind, string> = {
  terms: 'Full terms',
  scope: 'Scope of work',
  exclusions: 'Exclusions',
  warranty: 'Warranty',
  payment: 'Payment & holdback',
};

export interface DocumentTemplate {
  id: string;
  trade: DocumentTrade;
  kind: DocumentTemplateKind;
  title: string;
  /** One line for the picker. Carries the caveat, never a promise. */
  summary: string;
  body: string;
  version: string;
}

/**
 * The only placeholders a starter (or a company override) may use. Anything
 * else in {{...}} is reported as unknown and left visible, so a typo can
 * never silently print as a blank or be filled with the wrong value.
 */
export const KNOWN_PLACEHOLDERS = {
  company_name: { label: 'Company name', example: 'Prairie Electric Ltd.' },
  province: { label: 'Province / territory', example: 'Saskatchewan' },
  payment_days: { label: 'Payment due (days)', example: '30' },
  deposit_percent: { label: 'Deposit (%)', example: '25' },
  holdback_percent: { label: 'Holdback (%)', example: '10' },
  warranty_months: { label: 'Workmanship warranty (months)', example: '12' },
  validity_days: { label: 'Price valid (days)', example: '30' },
} as const;

export type PlaceholderKey = keyof typeof KNOWN_PLACEHOLDERS;

const PLACEHOLDER_RE = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;

export interface PlaceholderScan {
  /** Known placeholders used, in first-seen order. */
  known: PlaceholderKey[];
  /** {{...}} names that are not known placeholders, in first-seen order. */
  unknown: string[];
}

export function scanPlaceholders(text: string): PlaceholderScan {
  const known: PlaceholderKey[] = [];
  const unknown: string[] = [];
  for (const m of String(text ?? '').matchAll(PLACEHOLDER_RE)) {
    const key = m[1];
    if (key in KNOWN_PLACEHOLDERS) {
      if (!known.includes(key as PlaceholderKey)) known.push(key as PlaceholderKey);
    } else if (!unknown.includes(key)) unknown.push(key);
  }
  return { known, unknown };
}

/**
 * A placeholder value is a short single-line fact (a name, a number), never
 * document text. Control and bidi-override characters are stripped, line
 * breaks collapse to spaces so a value cannot forge a new clause or heading,
 * angle brackets are dropped so the value cannot become markup if a future
 * consumer renders HTML by mistake, and the length is capped.
 */
export function sanitizePlaceholderValue(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/[<>{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

export interface RenderedTemplate {
  text: string;
  /** Known placeholders with no usable value: left visible in the text. */
  missing: PlaceholderKey[];
  /** Unknown placeholders: left visible in the text, never guessed at. */
  unknown: string[];
  /** True only when nothing is missing or unknown. */
  complete: boolean;
}

/**
 * Fill known placeholders in one pass. A substituted value is never re-scanned,
 * so a company name containing {{province}} stays literal. Missing and
 * unknown placeholders stay visible in the output and are reported, instead
 * of printing as blanks a client could read as agreed terms.
 */
export function renderDocumentTemplate(body: string, values: Partial<Record<PlaceholderKey, unknown>> = {}): RenderedTemplate {
  const missing: PlaceholderKey[] = [];
  const unknown: string[] = [];
  const text = String(body ?? '').replace(PLACEHOLDER_RE, (whole, key: string) => {
    if (!(key in KNOWN_PLACEHOLDERS)) {
      if (!unknown.includes(key)) unknown.push(key);
      return whole;
    }
    const value = sanitizePlaceholderValue(values[key as PlaceholderKey]);
    if (!value) {
      if (!missing.includes(key as PlaceholderKey)) missing.push(key as PlaceholderKey);
      return whole;
    }
    return value;
  });
  return { text, missing, unknown, complete: missing.length === 0 && unknown.length === 0 };
}

export interface TermsIssue {
  code: 'too_long' | 'unknown_placeholder' | 'unfilled_placeholder' | 'unbalanced_braces' | 'review_note_left' | 'blank_left' | 'markup' | 'absolute_claim';
  message: string;
}

const ABSOLUTE_CLAIMS = [/\blifetime warranty\b/i, /\bguarantee[ds]?\b/i, /\bnever (?:leaks?|fails?|breaks?)\b/i, /\b100%\s+(?:satisfaction|guaranteed)\b/i];

/**
 * Guards for text a company saves as its own default terms (or pastes onto a
 * document): length against the saved-terms cap, placeholders that would
 * print literally, leftover review notes/blanks, markup, and absolute claims
 * a starter must never make. Warnings only — the contractor owns the wording.
 */
export function validateTermsText(text: string, maxChars: number = MAX_TERMS_CHARS): TermsIssue[] {
  const body = String(text ?? '');
  const issues: TermsIssue[] = [];
  if (body.length > maxChars) issues.push({ code: 'too_long', message: `Terms are ${body.length.toLocaleString('en-CA')} characters; the saved limit is ${maxChars.toLocaleString('en-CA')}. Shorten them before saving.` });
  const scan = scanPlaceholders(body);
  for (const key of scan.unknown) issues.push({ code: 'unknown_placeholder', message: `{{${key}}} is not a known placeholder, so it would print exactly like that. Fix the spelling or type the value in.` });
  for (const key of scan.known) issues.push({ code: 'unfilled_placeholder', message: `{{${key}}} is still unfilled and would print exactly like that. Fill it in or delete it.` });
  const withoutPlaceholders = body.replace(PLACEHOLDER_RE, '');
  if (withoutPlaceholders.includes('{{') || withoutPlaceholders.includes('}}')) issues.push({ code: 'unbalanced_braces', message: 'There are unmatched {{ or }} braces. Check the placeholder spelling.' });
  if (/\[review before sending/i.test(body)) issues.push({ code: 'review_note_left', message: 'The bracketed "review before sending" note is still in the text. Edit the wording, then delete the note.' });
  if (/(^|\s)__(\s|$|[.,;:])/.test(body)) issues.push({ code: 'blank_left', message: 'A "__" blank is still unfilled.' });
  if (/<\/?[a-z][^>]*>/i.test(body)) issues.push({ code: 'markup', message: 'Terms are plain text; HTML tags would print as typed. Remove the tags.' });
  for (const claim of ABSOLUTE_CLAIMS) {
    const hit = body.match(claim);
    if (hit) issues.push({ code: 'absolute_claim', message: `"${hit[0]}" is an absolute claim. Make sure you can stand behind it exactly as written, or soften it.` });
  }
  return issues;
}

export interface AppliedTemplate {
  text: string;
  added: boolean;
  /** Why nothing was added, when added is false. */
  problem?: string;
}

/**
 * Append a rendered starter to existing terms, or replace them. Appending the
 * same block twice is a no-op. Nothing is truncated silently: if the result
 * would pass the saved-terms cap, the original text comes back untouched
 * with the reason.
 */
export function applyTemplateToText(existing: string, rendered: string, mode: 'append' | 'replace' = 'append', maxChars: number = MAX_TERMS_CHARS): AppliedTemplate {
  const current = String(existing ?? '');
  const block = String(rendered ?? '').trim();
  if (!block) return { text: current, added: false, problem: 'That starter is empty, so nothing was added.' };
  if (mode === 'append' && current.includes(block)) return { text: current, added: false, problem: 'That wording is already in the terms, so it was not added twice.' };
  const next = mode === 'replace' || !current.trim() ? block : `${current.replace(/\s+$/, '')}\n\n${block}`;
  if (next.length > maxChars) return { text: current, added: false, problem: `Adding that would make the terms ${next.length.toLocaleString('en-CA')} characters, over the ${maxChars.toLocaleString('en-CA')} saved limit. Shorten the terms first; nothing was changed.` };
  return { text: next, added: true };
}

const REVIEW_NOTE = '[Review before sending: edit this wording to fit your company and this job, check it against the rules in your province and municipality, then delete this note.]';

const PAYMENT_CLAUSES = [
  'Payment: a deposit of {{deposit_percent}}% is due before work starts or special-order material is ordered, unless we agree otherwise in writing. Progress invoices may be issued as work is completed. Invoices are due within {{payment_days}} days of the invoice date. Taxes that apply to this contract in {{province}} are shown on the invoice.',
  'Holdback: where the law in {{province}} requires a holdback, {{holdback_percent}}% will be held back and released as that law allows. If no holdback is required on this job, none will be taken. Lien and prompt-payment deadlines differ by province; nothing here extends or shortens a deadline set by law.',
].join('\n\n');

const SHARED_CLAUSES = [
  'Changes: work outside the scope above is extra. We will price it and get your written approval before doing it, except emergency work needed to make the site safe, which we will tell you about as soon as practical.',
  'Site conditions: this price assumes the conditions we could see or were told about when pricing. Hidden conditions (for example rot, asbestos-containing material, buried services, or work by others that does not meet code) may change the price or schedule; we will explain the options before proceeding.',
  'Permits and code: work will be done to the code and permit requirements that apply in {{province}} and the local authority having jurisdiction (AHJ) at the time of the work. Permit and inspection fees are included only where the scope says so.',
].join('\n\n');

interface TradeWording {
  scope: string;
  exclusions: string[];
  warranty: string;
}

const TRADE_WORDING: Record<Exclude<DocumentTrade, 'general'>, TradeWording> = {
  electrical: {
    scope:
      'Scope of work: supply and install the electrical work listed in this document, including the devices, fixtures, panel work and circuits named in the line items. Circuits will be labelled at the panel for the work we install, and the work will be tested before we leave site.',
    exclusions: [
      'Utility company fees, service upgrades by the utility, and work on the utility side of the meter',
      'Drywall, paint and patching beyond the openings we make for our own work, unless listed above',
      'Fixtures, fans or devices supplied by the client (we install client-supplied items as-is; their warranty is the maker\'s, not ours)',
      'Repair of existing wiring, panels or devices that are not part of the listed scope',
      'Trenching, concrete cutting or coring, and locating private underground services, unless listed above',
    ],
    warranty:
      'Workmanship warranty: {{company_name}} warrants its installation work for {{warranty_months}} months from completion. If our work fails in that time because of how we installed it, we will repair it at no charge for our labour and the material we supplied. Breakers, devices and fixtures carry their manufacturer\'s warranty, which we will help you claim but do not extend. This warranty does not cover damage from misuse, overload, work by others, power surges, or existing wiring and equipment we did not install.',
  },
  plumbing: {
    scope:
      'Scope of work: supply and install the plumbing work listed in this document, including the fixtures, piping, valves and drains named in the line items. New work will be pressure- or leak-tested as the job allows before it is covered up, and shut-offs we install will be shown to you.',
    exclusions: [
      'Municipal water/sewer connection fees, and repair of the municipal side of the service',
      'Drywall, tile, paint and patching beyond the openings we make for our own work, unless listed above',
      'Fixtures supplied by the client (we install client-supplied items as-is; their warranty is the maker\'s, not ours)',
      'Clearing or repair of existing drains, sewers or water lines that are not part of the listed scope',
      'Excavation, concrete cutting and restoration, unless listed above',
    ],
    warranty:
      'Workmanship warranty: {{company_name}} warrants its installation work for {{warranty_months}} months from completion. If a joint, connection or fixture we installed leaks in that time because of how we installed it, we will repair it at no charge for our labour and the material we supplied. Fixtures, faucets, water heaters and pumps carry their manufacturer\'s warranty, which we will help you claim but do not extend. This warranty does not cover freezing, misuse, water quality or pressure problems, blockages from use, or existing piping and fixtures we did not install.',
  },
  hvac: {
    scope:
      'Scope of work: supply and install the heating, cooling or ventilation work listed in this document, including the equipment, duct, piping, venting and controls named in the line items. Equipment we install will be started up, checked for safe operation, and the basic controls shown to you.',
    exclusions: [
      'Electrical service or panel upgrades beyond the circuit work listed above',
      'Gas utility fees and work on the utility side of the meter',
      'Drywall, paint, roofing and structural work, unless listed above',
      'Equipment supplied by the client (we install client-supplied equipment as-is; its warranty is the maker\'s, not ours)',
      'Repair of existing ductwork, piping or equipment that is not part of the listed scope',
    ],
    warranty:
      'Workmanship warranty: {{company_name}} warrants its installation work for {{warranty_months}} months from completion. If our installation work fails in that time because of how we installed it, we will repair it at no charge for our labour and the material we supplied. Furnaces, air conditioners, heat pumps and controls carry their manufacturer\'s warranty (parts, and labour only where the maker offers it), which we will help you claim but do not extend. This warranty does not cover filters and routine maintenance, misuse, work by others, or existing equipment and ductwork we did not install. Some manufacturers require registration or regular maintenance to keep their warranty in force; check the paperwork we leave with you.',
  },
  carpentry: {
    scope:
      'Scope of work: supply and install the carpentry work listed in this document, including the framing, finishing, doors, windows or built-ins named in the line items, using the materials specified. Work areas will be left broom-clean at the end of each day we are on site.',
    exclusions: [
      'Electrical, plumbing and HVAC work, unless listed above and done by a licensed trade where required',
      'Painting, staining and finishing beyond what is listed above',
      'Materials or fixtures supplied by the client (we install client-supplied items as-is; their warranty is the maker\'s, not ours)',
      'Repair of existing rot, insect damage or structural problems found after opening up, unless listed above',
      'Permits, engineering and municipal fees, unless listed above',
    ],
    warranty:
      'Workmanship warranty: {{company_name}} warrants its installation work for {{warranty_months}} months from completion. If our work fails in that time because of how we built or installed it, we will repair it at no charge for our labour and the material we supplied. Doors, windows, hardware and manufactured products carry their manufacturer\'s warranty, which we will help you claim but do not extend. Wood moves with humidity: seasonal gaps, minor checking and nail pops from normal movement are not defects. This warranty does not cover misuse, water damage from other causes, or work by others.',
  },
};

function tradeTemplates(trade: Exclude<DocumentTrade, 'general'>): DocumentTemplate[] {
  const label = DOCUMENT_TRADE_LABEL[trade];
  const w = TRADE_WORDING[trade];
  const exclusions = `Exclusions — not included in this price unless a line item says otherwise:\n${w.exclusions.map((e) => `- ${e}`).join('\n')}`;
  const base = { trade, version: DOCUMENT_TEMPLATE_CATALOG_VERSION };
  return [
    {
      ...base,
      id: `${trade}-terms`,
      kind: 'terms',
      title: `${label} — full proposal terms`,
      summary: 'Scope, exclusions, payment, holdback, changes, permits/code and workmanship warranty in one starter.',
      body: [w.scope, exclusions, PAYMENT_CLAUSES, SHARED_CLAUSES, w.warranty, REVIEW_NOTE].join('\n\n'),
    },
    {
      ...base,
      id: `${trade}-scope`,
      kind: 'scope',
      title: `${label} — scope of work`,
      summary: 'A plain scope paragraph to edit with the actual line items for the job.',
      body: [w.scope, REVIEW_NOTE].join('\n\n'),
    },
    {
      ...base,
      id: `${trade}-exclusions`,
      kind: 'exclusions',
      title: `${label} — exclusions list`,
      summary: 'Common things clients assume are included. Delete what you do include.',
      body: [exclusions, REVIEW_NOTE].join('\n\n'),
    },
    {
      ...base,
      id: `${trade}-warranty`,
      kind: 'warranty',
      title: `${label} — workmanship warranty`,
      summary: 'Workmanship cover with the manufacturer warranty kept separate, and common non-cover named.',
      body: [w.warranty, REVIEW_NOTE].join('\n\n'),
    },
  ];
}

const GENERAL_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'general-payment-holdback',
    trade: 'general',
    kind: 'payment',
    title: 'Any trade — payment, deposit & holdback',
    summary: 'Deposit, progress invoices, due days, taxes on the invoice, and holdback only where the law requires it.',
    body: [PAYMENT_CLAUSES, REVIEW_NOTE].join('\n\n'),
    version: DOCUMENT_TEMPLATE_CATALOG_VERSION,
  },
  {
    id: 'general-changes-delays',
    trade: 'general',
    kind: 'terms',
    title: 'Any trade — changes, hidden conditions & delays',
    summary: 'Written approval for extras, hidden-condition wording, and schedule honesty without promising dates.',
    body: [
      SHARED_CLAUSES,
      'Schedule: start and completion dates are estimates based on material availability, inspections, weather and other trades. We will tell you promptly if something moves the schedule; a date in this document is not a completion promise unless it says so in writing.',
      'Access: the price assumes reasonable access to the work area and to water and power where the job needs them. Delays caused by lack of access may change the price or schedule.',
      REVIEW_NOTE,
    ].join('\n\n'),
    version: DOCUMENT_TEMPLATE_CATALOG_VERSION,
  },
  {
    id: 'general-validity',
    trade: 'general',
    kind: 'terms',
    title: 'Any trade — price validity & material changes',
    summary: 'How long the price stands, and what happens if material pricing moves after that.',
    body: [
      'Price validity: this price is valid for {{validity_days}} days from the date on this document. After that, material and equipment pricing may have changed and we may need to re-price before starting.',
      'If a specified product is discontinued or unavailable, we will propose an equivalent and get your approval before substituting; any price difference will be shown in writing.',
      REVIEW_NOTE,
    ].join('\n\n'),
    version: DOCUMENT_TEMPLATE_CATALOG_VERSION,
  },
  {
    id: 'general-warranty',
    trade: 'general',
    kind: 'warranty',
    title: 'Any trade — workmanship warranty (short)',
    summary: 'Short workmanship wording for small jobs; manufacturer warranties stay separate.',
    body: [
      'Workmanship warranty: {{company_name}} warrants its installation work for {{warranty_months}} months from completion. If our work fails in that time because of how we installed it, we will repair it at no charge for our labour and the material we supplied. Products and equipment carry their manufacturer\'s warranty, which we will help you claim but do not extend. This warranty does not cover misuse, work by others, or existing work and equipment we did not install.',
      REVIEW_NOTE,
    ].join('\n\n'),
    version: DOCUMENT_TEMPLATE_CATALOG_VERSION,
  },
];

export const DOCUMENT_TEMPLATES: readonly DocumentTemplate[] = [
  ...tradeTemplates('electrical'),
  ...tradeTemplates('plumbing'),
  ...tradeTemplates('hvac'),
  ...tradeTemplates('carpentry'),
  ...GENERAL_TEMPLATES,
];

export function getDocumentTemplate(id: string): DocumentTemplate | undefined {
  return DOCUMENT_TEMPLATES.find((t) => t.id === id);
}

/** Starters for one trade, with the any-trade wording after the trade's own. */
export function templatesForTrade(trade: DocumentTrade): DocumentTemplate[] {
  if (trade === 'general') return DOCUMENT_TEMPLATES.filter((t) => t.trade === 'general');
  return [...DOCUMENT_TEMPLATES.filter((t) => t.trade === trade), ...DOCUMENT_TEMPLATES.filter((t) => t.trade === 'general')];
}

export function searchDocumentTemplates(query: string, trade?: DocumentTrade, kind?: DocumentTemplateKind): DocumentTemplate[] {
  const pool = trade ? templatesForTrade(trade) : [...DOCUMENT_TEMPLATES];
  const q = String(query ?? '').trim().toLowerCase();
  return pool.filter((t) => (!kind || t.kind === kind) && (!q || `${t.title} ${t.summary} ${DOCUMENT_TRADE_LABEL[t.trade]} ${DOCUMENT_KIND_LABEL[t.kind]}`.toLowerCase().includes(q)));
}

/** True when a starter copied earlier predates the current catalog wording. */
export function isTemplateOutdated(appliedVersion: string | null | undefined): boolean {
  return !!appliedVersion && appliedVersion !== DOCUMENT_TEMPLATE_CATALOG_VERSION;
}

export interface ResolvedTerms {
  text: string;
  /** Where the text came from, so the UI never passes a starter off as the company's own words. */
  source: 'company' | 'template' | 'none';
  templateId?: string;
}

/**
 * Precedence for document terms: the company's own saved wording always wins
 * over a starter, a chosen starter is used only when the company has none,
 * and with neither the result is honestly empty rather than invented terms.
 */
export function resolveDocumentTerms(companyTerms: string | null | undefined, templateId?: string, values: Partial<Record<PlaceholderKey, unknown>> = {}): ResolvedTerms {
  const own = String(companyTerms ?? '').trim();
  if (own) return { text: own, source: 'company' };
  const template = templateId ? getDocumentTemplate(templateId) : undefined;
  if (template) return { text: renderDocumentTemplate(template.body, values).text, source: 'template', templateId: template.id };
  return { text: '', source: 'none' };
}
