// Canada's provinces and territories, with the time zone most of each one keeps.
// A few provinces span zones (BC, ON, QC, NL, NU); the zone here is the one the
// bulk of the population — and a contractor's head office — is likeliest to use.
// Saskatchewan does not observe daylight saving time: America/Regina is CST
// (UTC-6) all year, which is exactly why dates must go through Intl with an
// explicit zone instead of a fixed offset.
export const PROVINCES = [
  { code: 'AB', name: 'Alberta', timeZone: 'America/Edmonton' },
  { code: 'BC', name: 'British Columbia', timeZone: 'America/Vancouver' },
  { code: 'SK', name: 'Saskatchewan', timeZone: 'America/Regina' },
  { code: 'MB', name: 'Manitoba', timeZone: 'America/Winnipeg' },
  { code: 'ON', name: 'Ontario', timeZone: 'America/Toronto' },
  { code: 'QC', name: 'Quebec', timeZone: 'America/Toronto' },
  { code: 'NB', name: 'New Brunswick', timeZone: 'America/Moncton' },
  { code: 'NS', name: 'Nova Scotia', timeZone: 'America/Halifax' },
  { code: 'PE', name: 'Prince Edward Island', timeZone: 'America/Halifax' },
  { code: 'NL', name: 'Newfoundland and Labrador', timeZone: 'America/St_Johns' },
  { code: 'YT', name: 'Yukon', timeZone: 'America/Whitehorse' },
  { code: 'NT', name: 'Northwest Territories', timeZone: 'America/Yellowknife' },
  { code: 'NU', name: 'Nunavut', timeZone: 'America/Iqaluit' },
] as const;

export type ProvinceCode = (typeof PROVINCES)[number]['code'];

export const PROVINCE_CODES: readonly ProvinceCode[] = PROVINCES.map((p) => p.code);

/** Spellings people actually type, keyed by their letters-only lowercase form. */
const ALIASES: Record<string, ProvinceCode> = {
  alta: 'AB',
  bc: 'BC',
  sask: 'SK',
  man: 'MB',
  ont: 'ON',
  que: 'QC',
  pq: 'QC',
  pei: 'PE',
  newfoundland: 'NL',
  labrador: 'NL',
  nwt: 'NT',
  yukonterritory: 'YT',
};

const lettersOnly = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents: Québec -> Quebec
    .toLowerCase()
    .replace(/[^a-z]/g, '');

/**
 * The province code for a code or name in any case or spacing ("sk", " Sask. ",
 * "Saskatchewan", "Québec"), or null when it is not a Canadian province or
 * territory. Use this instead of comparing raw strings: company rows and
 * imports have carried lowercase and full-name values.
 */
export function normalizeProvinceCode(value: unknown): ProvinceCode | null {
  if (typeof value !== 'string') return null;
  const key = lettersOnly(value.trim());
  if (!key) return null;
  const byCodeOrName = PROVINCES.find((p) => lettersOnly(p.code) === key || lettersOnly(p.name) === key);
  return byCodeOrName?.code ?? ALIASES[key] ?? null;
}

/** The province a link asks a calculator to open on (`?province=AB`), or null. An outreach email sends the contractor's own. */
export function provinceFromParams(params: URLSearchParams): ProvinceCode | null {
  return normalizeProvinceCode(params.get('province'));
}

export function isProvinceCode(value: unknown): value is ProvinceCode {
  return typeof value === 'string' && PROVINCE_CODES.includes(value as ProvinceCode);
}

export function provinceName(code: string | null | undefined): string {
  const normalized = normalizeProvinceCode(code);
  if (normalized) return PROVINCES.find((p) => p.code === normalized)!.name;
  return typeof code === 'string' ? code.trim() : '';
}

/**
 * The company's time zone. An unknown or missing province falls back to
 * America/Toronto (the historical default) rather than the server's zone,
 * which is UTC in production and shifts evening work to the next day.
 * Check with normalizeProvinceCode first when the distinction matters.
 */
export function provinceTimeZone(code: string | null | undefined): string {
  const normalized = normalizeProvinceCode(code);
  return PROVINCES.find((p) => p.code === normalized)?.timeZone ?? 'America/Toronto';
}
