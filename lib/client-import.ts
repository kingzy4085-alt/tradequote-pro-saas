// Bringing an existing client list in from a spreadsheet, without trusting the file.
//
// The preview is the product: nothing is saved until the owner has seen, row by row, what
// will be created, what will be skipped as a duplicate, and what is wrong. The same pure
// function runs for the preview and again on the server at confirm time against the
// clients that exist then, so a stale preview can never create a duplicate the preview
// promised to skip. Importing never sends email and never creates a login.

export const CLIENT_IMPORT_MAX_ROWS = 500;
export const CLIENT_IMPORT_MAX_CHARS = 200_000;

export type ClientStatus = 'Lead' | 'Active Client' | 'Inactive';

export interface ImportClient {
  title: string;
  status: ClientStatus;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  project_site: string | null;
}

export interface ExistingClient {
  title?: unknown;
  email?: unknown;
  phone?: unknown;
  project_site?: unknown;
}

export interface ImportRow {
  /** 1-based line in the file, header included, so the owner can find it in their sheet. */
  line: number;
  client: ImportClient | null;
  outcome: 'ready' | 'duplicate' | 'error';
  /** Why it is skipped, or what to fix. Empty for a clean ready row. */
  reasons: string[];
  warnings: string[];
}

export interface ClientImportPreview {
  rows: ImportRow[];
  ready: number;
  duplicates: number;
  errors: number;
  /** Set when the whole file cannot be read; rows is then empty. */
  fileError: string | null;
  /** Headers we recognised, for showing the owner what was matched. */
  matchedHeaders: string[];
  ignoredHeaders: string[];
}

const HEADER_ALIASES: Record<string, keyof ImportClient> = {
  client: 'title', name: 'title', company: 'title', 'company name': 'title', 'client name': 'title',
  customer: 'title', 'customer name': 'title', business: 'title', account: 'title',
  contact: 'contact_person', 'contact person': 'contact_person', 'contact name': 'contact_person',
  email: 'email', 'e-mail': 'email', 'email address': 'email', 'contact email': 'email',
  phone: 'phone', telephone: 'phone', mobile: 'phone', cell: 'phone', 'phone number': 'phone', 'contact phone': 'phone',
  site: 'project_site', facility: 'project_site', 'project site': 'project_site', location: 'project_site',
  address: 'project_site', 'site / facility': 'project_site',
  status: 'status', type: 'status',
};

const STATUS_ALIASES: Record<string, ClientStatus> = {
  lead: 'Lead', prospect: 'Lead', new: 'Lead',
  active: 'Active Client', 'active client': 'Active Client', client: 'Active Client', customer: 'Active Client',
  inactive: 'Inactive', dormant: 'Inactive', former: 'Inactive', archived: 'Inactive',
};

/** A phone as its last 10 digits, so 306-555-0100, (306) 555 0100 and +1 306 555 0100 are one number. */
export function phoneKey(value: unknown): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits.length >= 7 ? digits : '';
}

export const emailKey = (value: unknown): string => String(value ?? '').trim().toLowerCase();

/** A company name with legal suffixes and punctuation dropped: "Prairie Electric Ltd." = "prairie electric". */
export function companyKey(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[.,'’]/g, ' ')
    .replace(/\b(ltd|limited|inc|incorporated|corp|corporation|llc|ulc|co|company|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const isSampleTitle = (value: unknown): boolean =>
  /^\s*sample\s*[:\-]/i.test(String(value ?? '')) || companyKey(value) === 'sample client';

const clean = (value: string): string =>
  // A leading apostrophe is how a spreadsheet export escapes a formula cell (see lib/csv.ts);
  // it is not part of the name. A formula itself is never a client name.
  value.replace(/^\uFEFF/, '').trim().replace(/^'(?=[=+\-@])/, '').slice(0, 200);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** RFC 4180 rows: quoted cells may hold commas, doubled quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error('unclosed quote');
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function previewClientImport(csv: string, existing: readonly ExistingClient[] = []): ClientImportPreview {
  const empty = (fileError: string): ClientImportPreview => ({ rows: [], ready: 0, duplicates: 0, errors: 0, fileError, matchedHeaders: [], ignoredHeaders: [] });
  if (!csv.trim()) return empty('The file is empty. Paste or choose a CSV with a header row first.');
  if (csv.length > CLIENT_IMPORT_MAX_CHARS) return empty(`That file is too large to import at once (over ${CLIENT_IMPORT_MAX_CHARS / 1000} KB of text). Split it and import in parts.`);

  let table: string[][];
  try {
    table = parseCsv(csv);
  } catch {
    return empty('That file could not be read as CSV — a quoted cell is never closed. Re-export it from your spreadsheet and try again.');
  }
  if (table.length < 2) return empty('Only a header row was found. Add at least one client row under the headers.');

  const headers = table[0].map((h) => clean(h).toLowerCase());
  const columns = new Map<number, keyof ImportClient>();
  const matchedHeaders: string[] = [];
  const ignoredHeaders: string[] = [];
  headers.forEach((h, i) => {
    const field = HEADER_ALIASES[h];
    if (field && ![...columns.values()].includes(field)) { columns.set(i, field); matchedHeaders.push(table[0][i].trim()); }
    else if (h) ignoredHeaders.push(table[0][i].trim());
  });
  if (![...columns.values()].includes('title')) {
    return { ...empty('No client name column found. Name one column Client, Company or Name, then try again.'), matchedHeaders, ignoredHeaders };
  }
  const dataRows = table.slice(1);
  if (dataRows.length > CLIENT_IMPORT_MAX_ROWS) {
    return { ...empty(`That file has ${dataRows.length} client rows. Import at most ${CLIENT_IMPORT_MAX_ROWS} at a time so every row can be checked.`), matchedHeaders, ignoredHeaders };
  }

  const seenEmail = new Map<string, string>();
  const seenPhone = new Map<string, string>();
  const seenName = new Map<string, string>();
  for (const c of existing) {
    const label = String(c.title ?? 'an existing client');
    if (emailKey(c.email)) seenEmail.set(emailKey(c.email), label);
    if (phoneKey(c.phone)) seenPhone.set(phoneKey(c.phone), label);
    if (companyKey(c.title)) seenName.set(companyKey(c.title), label);
  }

  const rows: ImportRow[] = dataRows.map((cells, index) => {
    const line = index + 2;
    const raw: Partial<Record<keyof ImportClient, string>> = {};
    for (const [i, field] of columns) raw[field] = clean(cells[i] ?? '');
    const reasons: string[] = [];
    const warnings: string[] = [];
    const title = raw.title ?? '';
    if (!title) reasons.push('No client name on this row.');
    if (title && isSampleTitle(title)) reasons.push('This looks like the sample client, so it is not imported as a real client.');
    if (title && /^[=+\-@]/.test(title)) reasons.push('The name starts like a spreadsheet formula, so it is not imported. Rename it in the sheet.');

    const email = raw.email ? emailKey(raw.email) : null;
    if (email && !EMAIL.test(email)) reasons.push(`"${raw.email}" is not a valid email address.`);
    const phone = raw.phone || null;
    if (phone && !phoneKey(phone)) reasons.push(`"${phone}" does not look like a phone number.`);
    if (!email && !phone) warnings.push('No phone and no email — quotes and invoices will have nowhere to go.');

    let status: ClientStatus = 'Active Client';
    if (raw.status) {
      const mapped = STATUS_ALIASES[raw.status.toLowerCase()];
      if (mapped) status = mapped;
      else warnings.push(`Status "${raw.status}" was not recognised, so this imports as Active Client.`);
    }

    const client: ImportClient | null = title
      ? { title, status, contact_person: raw.contact_person || null, email, phone, project_site: raw.project_site || null }
      : null;

    if (reasons.length || !client) return { line, client, outcome: 'error' as const, reasons, warnings };

    // Duplicates are skipped, never merged and never overwritten: merging two client
    // records would move quotes and invoices, and that is a decision for a person
    // looking at both records, not for an import.
    const dupOf =
      (email && seenEmail.get(email) && `same email as ${seenEmail.get(email)}`) ||
      (phone && phoneKey(phone) && seenPhone.get(phoneKey(phone)) && `same phone as ${seenPhone.get(phoneKey(phone))}`) ||
      (seenName.get(companyKey(title)) && `same client name as ${seenName.get(companyKey(title))}`);
    if (dupOf) return { line, client, outcome: 'duplicate' as const, reasons: [`Skipped — ${dupOf}. Nothing was merged or overwritten.`], warnings };

    if (email) seenEmail.set(email, title);
    if (phone && phoneKey(phone)) seenPhone.set(phoneKey(phone), title);
    seenName.set(companyKey(title), title);
    return { line, client, outcome: 'ready' as const, reasons: [], warnings };
  });

  return {
    rows,
    ready: rows.filter((r) => r.outcome === 'ready').length,
    duplicates: rows.filter((r) => r.outcome === 'duplicate').length,
    errors: rows.filter((r) => r.outcome === 'error').length,
    fileError: null,
    matchedHeaders,
    ignoredHeaders,
  };
}

/** The rows a confirm may insert, re-derived from the preview so callers cannot widen it. */
export const importableClients = (preview: ClientImportPreview): ImportClient[] =>
  preview.fileError ? [] : preview.rows.filter((r) => r.outcome === 'ready' && r.client).map((r) => r.client!);
