// City x trade calculator pages, generated from data.
//
// The city list is not invented: every city here is a metro pricing region that already exists in
// lib/costbook/regions.ts (REGIONS), so the calculator on each page can open on that city's own
// region code and price with that region's material factor. Quebec cities (Montreal, Quebec City)
// are deliberately excluded: there is no French copy yet, and Quebec leads are not contacted
// until there is. Do not add a QC city to this file until that changes.
//
// Rollout is staged: CITY_TRADE_PAGES is the full matrix, FIRST_BATCH_PAGES is what actually
// renders (generateStaticParams in city/[slug]/page.tsx). The next six are
// written in NEXT_PAGES and appear by themselves once their permit facts are added. No new route code.
import { getRegion } from '@/lib/costbook';

export interface City {
  slug: string;
  name: string;
  /** Province code, matching lib/provinces.ts and the province part of the costbook region. */
  province: string;
  provinceName: string;
  /** Metro region code in lib/costbook/regions.ts, e.g. AB-CALGARY. The calculator opens on it. */
  regionCode: string;
}

export const CITIES: readonly City[] = [
  { slug: 'vancouver', name: 'Vancouver', province: 'BC', provinceName: 'British Columbia', regionCode: 'BC-VANCOUVER' },
  { slug: 'victoria', name: 'Victoria', province: 'BC', provinceName: 'British Columbia', regionCode: 'BC-VICTORIA' },
  { slug: 'kelowna', name: 'Kelowna', province: 'BC', provinceName: 'British Columbia', regionCode: 'BC-KELOWNA' },
  { slug: 'calgary', name: 'Calgary', province: 'AB', provinceName: 'Alberta', regionCode: 'AB-CALGARY' },
  { slug: 'edmonton', name: 'Edmonton', province: 'AB', provinceName: 'Alberta', regionCode: 'AB-EDMONTON' },
  { slug: 'saskatoon', name: 'Saskatoon', province: 'SK', provinceName: 'Saskatchewan', regionCode: 'SK-SASKATOON' },
  { slug: 'regina', name: 'Regina', province: 'SK', provinceName: 'Saskatchewan', regionCode: 'SK-REGINA' },
  { slug: 'winnipeg', name: 'Winnipeg', province: 'MB', provinceName: 'Manitoba', regionCode: 'MB-WINNIPEG' },
  { slug: 'toronto', name: 'Toronto', province: 'ON', provinceName: 'Ontario', regionCode: 'ON-TORONTO' },
  { slug: 'ottawa', name: 'Ottawa', province: 'ON', provinceName: 'Ontario', regionCode: 'ON-OTTAWA' },
  { slug: 'hamilton', name: 'Hamilton', province: 'ON', provinceName: 'Ontario', regionCode: 'ON-HAMILTON' },
  { slug: 'london', name: 'London', province: 'ON', provinceName: 'Ontario', regionCode: 'ON-LONDON' },
  { slug: 'moncton', name: 'Moncton', province: 'NB', provinceName: 'New Brunswick', regionCode: 'NB-MONCTON' },
  { slug: 'saint-john', name: 'Saint John', province: 'NB', provinceName: 'New Brunswick', regionCode: 'NB-SAINTJOHN' },
  { slug: 'halifax', name: 'Halifax', province: 'NS', provinceName: 'Nova Scotia', regionCode: 'NS-HALIFAX' },
  { slug: 'charlottetown', name: 'Charlottetown', province: 'PE', provinceName: 'Prince Edward Island', regionCode: 'PE-CHARLOTTETOWN' },
  { slug: 'st-johns', name: "St. John's", province: 'NL', provinceName: 'Newfoundland and Labrador', regionCode: 'NL-STJOHNS' },
  { slug: 'whitehorse', name: 'Whitehorse', province: 'YT', provinceName: 'Yukon', regionCode: 'YT-WHITEHORSE' },
  { slug: 'yellowknife', name: 'Yellowknife', province: 'NT', provinceName: 'Northwest Territories', regionCode: 'NT-YELLOWKNIFE' },
  { slug: 'iqaluit', name: 'Iqaluit', province: 'NU', provinceName: 'Nunavut', regionCode: 'NU-IQALUIT' },
] as const;

export interface CityTrade {
  slug: string;
  /** Trade-page slug: /electrical, /plumbing, /hvac, /general-carpenter. */
  tradeSlug: 'electrical' | 'plumbing' | 'hvac' | 'general-carpenter';
  label: string;
  audience: string;
  /** Job-template trade, as used by components/marketing/job-templates.ts. */
  templateTrade: 'electrical' | 'plumbing' | 'hvac' | 'carpentry';
  /** The flagship JOB_PAGES slug (app/free-calculators/jobs.ts) embedded on the city page. */
  jobSlug: string;
}

export const CITY_TRADES: readonly CityTrade[] = [
  { slug: 'electrical', tradeSlug: 'electrical', label: 'Electrical', audience: 'electrical contractors', templateTrade: 'electrical', jobSlug: '200a-service-upgrade' },
  { slug: 'plumbing', tradeSlug: 'plumbing', label: 'Plumbing', audience: 'plumbing contractors', templateTrade: 'plumbing', jobSlug: 'water-heater-replacement' },
  { slug: 'hvac', tradeSlug: 'hvac', label: 'HVAC', audience: 'HVAC contractors', templateTrade: 'hvac', jobSlug: 'furnace-replacement' },
  { slug: 'general-carpenter', tradeSlug: 'general-carpenter', label: 'General Carpenter', audience: 'general carpenter contractors', templateTrade: 'carpentry', jobSlug: 'basement-finishing' },
] as const;

/**
 * What the city's own page says about the permit for the one job on this page. Shown as text only: the fee is a
 * string on purpose, so it can never be added into the calculator's total.
 */
export interface PermitFacts {
  /** Who issues the permit for this job, e.g. the city or the provincial safety authority. */
  issuedBy: string;
  /** The fee or the formula, in the words a contractor would use. */
  fee: string;
  /** One local rule worth knowing before quoting. */
  rule: string;
  /** The official page the fee came from, and the rule too unless ruleSourceUrl is set. */
  sourceUrl: string;
  /** The official page the rule came from, when it is a different one. */
  ruleSourceUrl?: string;
  /** Date someone read those pages, YYYY-MM-DD. */
  checked: string;
}

export interface CityTradePage {
  /** URL slug under /free-calculators/city/, e.g. calgary-electrical. */
  slug: string;
  citySlug: string;
  tradeSlug: CityTrade['slug'];
  title: string;
  description: string;
  heading: string;
  /** Hand-written local intro. Generic trade/work wording only: no local statistics, no typed-in prices. */
  intro: string;
  /** Leave out until every field has been read on the official page. No facts, no permit section. */
  permit?: PermitFacts;
}

/** The full rollout matrix: every city x every trade. 20 cities x 4 trades = 80 pages, Quebec excluded. */
export const CITY_TRADE_PAGES: readonly { slug: string; city: City; trade: CityTrade }[] = CITIES.flatMap((city) =>
  CITY_TRADES.map((trade) => ({ slug: `${city.slug}-${trade.slug}`, city, trade })),
);

/**
 * Six more pages, chosen because the city publishes its own permit rules for the job. Each one stays off the site
 * (no page, no link, no sitemap entry) until its `permit` facts are filled in from the official page.
 */
export const NEXT_PAGES: readonly CityTradePage[] = [
  {
    slug: 'vancouver-electrical',
    citySlug: 'vancouver',
    tradeSlug: 'electrical',
    title: '200 A service upgrade calculator for Vancouver contractors',
    description: 'Price a 200 A service upgrade in Vancouver, British Columbia: loadcentre, meter socket, copper, labour hours, markup and tax. Free for electrical contractors, no signup.',
    heading: '200 A service upgrade calculator for Vancouver',
    intro: 'Older Vancouver houses can hide a tight meter location or a long run to the panel. Walk the route first, then price the loadcentre, meter socket, copper and hours here.',
    permit: {
      issuedBy: 'City of Vancouver, as an electrical permit.',
      fee: '2027 rate, by cost of materials and labour: over $1,000 and up to $10,000, $252.00 plus $82.50 for each $1,000 or part over $1,000. Over $10,000 and up to $50,000, $1,150.00 plus $44.70 for each $1,000 or part over $10,000.',
      rule: 'The applicant must be a licensed electrical contractor with a valid City of Vancouver or inter-municipal business licence. Some owners of detached homes are an exception.',
      sourceUrl: 'https://council.vancouver.ca/20261215/documents/r1f.pdf',
      ruleSourceUrl: 'https://vancouver.ca/home-property-development/electrical-permit.aspx',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'vancouver-plumbing',
    citySlug: 'vancouver',
    tradeSlug: 'plumbing',
    title: 'Water heater replacement calculator for Vancouver plumbers',
    description: 'Price a gas, electric or tankless water heater replacement in Vancouver, British Columbia: heater, valve, copper, labour hours, markup and tax. Free, no signup.',
    heading: 'Water heater replacement calculator for Vancouver',
    intro: 'Going from a tank to tankless in a Vancouver home changes more than the heater. Price the unit here, then list any gas line, venting or condensate work separately.',
    permit: {
      issuedBy: 'City of Vancouver, as a gas permit, for a gas heater. The City lists replacing an existing electric tank as work that needs no permit.',
      fee: '2027 rate: $69.00 for each replacement gas water heater.',
      rule: 'From January 1, 2028, a replacement water heater in a detached home or duplex must be at least 100% efficient, with some exceptions.',
      sourceUrl: 'https://council.vancouver.ca/20261215/documents/r1f.pdf',
      ruleSourceUrl: 'https://vancouver.ca/green-vancouver/green-home-retrofits.aspx',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'toronto-general-carpenter',
    citySlug: 'toronto',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Toronto contractors',
    description: 'Price a basement finish in Toronto, Ontario by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Toronto',
    intro: 'A Toronto basement quote is easier to defend when the open area and the extras are separate. Price the floor area here, then add the bathroom, bedrooms or side entrance.',
    permit: {
      issuedBy: 'City of Toronto, Toronto Building.',
      fee: '2026 rate: $6.20 per square metre, $214.79 minimum. The City says fees rise 4% on January 1, 2027.',
      rule: 'Finishing a house basement needs no permit when there are no structural or material alterations, no additional dwelling unit and no new plumbing.',
      sourceUrl: 'https://www.toronto.ca/services-payments/building-construction/building-permit/before-you-apply-for-a-building-permit/building-permit-fees',
      ruleSourceUrl: 'https://www.toronto.ca/services-payments/building-construction/building-permit/before-you-apply-for-a-building-permit/when-do-i-need-a-building-permit',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'winnipeg-electrical',
    citySlug: 'winnipeg',
    tradeSlug: 'electrical',
    title: '200 A service upgrade calculator for Winnipeg contractors',
    description: 'Price a 200 A service upgrade in Winnipeg, Manitoba: loadcentre, meter socket, copper, labour hours, markup and tax. Free for electrical contractors, no signup.',
    heading: '200 A service upgrade calculator for Winnipeg',
    intro: 'Before you price a Winnipeg service upgrade, note the cable run, the grounding and what has to move to the new panel. Then set your rate and check the hours below.',
  },
  {
    slug: 'saskatoon-general-carpenter',
    citySlug: 'saskatoon',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Saskatoon contractors',
    description: 'Price a basement finish in Saskatoon, Saskatchewan by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Saskatoon',
    intro: 'Measure the Saskatoon basement, take out the furnace room and storage, and price only what gets finished. The square footage below drives the framing, drywall and flooring.',
    permit: {
      issuedBy: 'City of Saskatoon, Building Standards.',
      fee: '2027 rate: $0.36 per square foot, $167.00 minimum.',
      rule: 'Each bedroom window must open to at least 0.35 square metres (3.8 square feet), with no dimension under 380 mm (15 inches).',
      sourceUrl: 'https://www.saskatoon.ca/services-residents/homebuilding-renovations-improvements/getting-started/building-permit-fees',
      ruleSourceUrl: 'https://www.saskatoon.ca/sites/default/files/documents/community-services/building-standards/basement_development_project_guide.pdf',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'ottawa-general-carpenter',
    citySlug: 'ottawa',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Ottawa contractors',
    description: 'Price a basement finish in Ottawa, Ontario by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Ottawa',
    intro: 'Use this for the first number on an Ottawa basement, while you are still in the house. Change the area as the client decides what stays unfinished and watch the total move.',
    permit: {
      issuedBy: 'City of Ottawa, Building Code Services.',
      fee: '2026 rate: $12.75 per $1,000 of the value of the work, $117.00 minimum. Check the 2027 rate before you quote.',
      rule: 'Framing is inspected when it is complete, and insulation and vapour barrier when that work is complete.',
      sourceUrl: 'https://ottawa.ca/en/planning-development-and-construction/building-and-renovating/forms-applications-and-fees/comprehensive-building-code-fee-schedule',
      ruleSourceUrl: 'https://ottawa.ca/en/planning-development-and-construction/building-and-renovating/do-i-need-building-permit/finishing-basement',
      checked: '2026-12-30',
    },
  },
];

/**
 * The pages that render: 8 hand-written ones, plus each of NEXT_PAGES once it has its permit facts.
 * The headings name the one job the page prices. Do not write that a city has its own prices: the labour rate is
 * the province's everywhere, and several cities (Calgary, Edmonton, Regina, Winnipeg) also share its material prices.
 * cityPriceBasis() says which, from the cost book.
 */
export const FIRST_BATCH_PAGES: readonly CityTradePage[] = [
  {
    slug: 'calgary-electrical',
    citySlug: 'calgary',
    tradeSlug: 'electrical',
    title: '200 A service upgrade calculator for Calgary contractors',
    description: 'Price a 200 A service upgrade in Calgary, Alberta: loadcentre, meter socket, copper, labour hours, markup and tax. Free for electrical contractors, no signup.',
    heading: '200 A service upgrade calculator for Calgary',
    intro: 'Price a Calgary service upgrade before you leave the site. Set the size, your labour rate and your markup, and the materials, hours and tax follow.',
    permit: {
      issuedBy: 'City of Calgary, as an electrical trade permit.',
      fee: '2026 rate: $112 plus $9.79 per $1,000 of construction value, plus a 4% safety codes fee ($4.50 minimum). $116.50 minimum in total. Check the 2027 rate before you quote.',
      rule: 'Panelboard replacements and service upgrades always require a permit.',
      sourceUrl: 'https://www.calgary.ca/content/dam/www/pda/pd/documents/fees/building-and-trade-permit-fee-schedule.pdf',
      ruleSourceUrl: 'https://www.calgary.ca/content/dam/www/pda/pd/documents/building/electrical-inspections-green-sticker-policy.pdf',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'edmonton-electrical',
    citySlug: 'edmonton',
    tradeSlug: 'electrical',
    title: '200 A service upgrade calculator for Edmonton contractors',
    description: 'Price a 200 A service upgrade in Edmonton, Alberta: loadcentre, meter socket, copper, labour hours, markup and tax. Free for electrical contractors, no signup.',
    heading: '200 A service upgrade calculator for Edmonton',
    intro: 'Quoting a service upgrade in Edmonton? Start from the material list and hours below, put in your own rate, and check the total before you send it.',
    permit: {
      issuedBy: 'City of Edmonton, as a stand-alone electrical permit.',
      fee: '2026 rate, by installation cost: $160 up to $3,000, $230 up to $10,000, $405 up to $50,000, plus a 4% safety codes fee ($4.50 minimum). Check the 2027 rate before you quote.',
      rule: 'EPCOR approval has to be there at the inspection when the service is greater than the typical 100 A.',
      sourceUrl: 'https://www.edmonton.ca/sites/default/files/public-files/upe-planning-and-development-fee-schedules-consolidated.pdf',
      ruleSourceUrl: 'https://www.edmonton.ca/sites/default/files/public-files/Electrical_Service_Inspection.pdf',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'toronto-plumbing',
    citySlug: 'toronto',
    tradeSlug: 'plumbing',
    title: 'Water heater replacement calculator for Toronto plumbers',
    description: 'Price a gas, electric or tankless water heater replacement in Toronto, Ontario: heater, valve, copper, labour hours, markup and tax. Free, no signup.',
    heading: 'Water heater replacement calculator for Toronto',
    intro: 'Price a Toronto water heater swap with your own labour rate and markup. Change the heater type and the materials and hours change with it.',
    permit: {
      issuedBy: 'The City lists installing a hot water tank in a house as work that does not need a building permit.',
      fee: 'No City building permit fee for that work.',
      rule: 'Only TSSA-registered contractors and certified fuel technicians may install a fuel-burning water heater in Ontario.',
      sourceUrl: 'https://www.toronto.ca/services-payments/building-construction/building-permit/before-you-apply-for-a-building-permit/when-do-i-need-a-building-permit',
      ruleSourceUrl: 'https://www.tssa.org/protecting-ontarians-fraudulent-fuels-workers',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'hamilton-plumbing',
    citySlug: 'hamilton',
    tradeSlug: 'plumbing',
    title: 'Water heater replacement calculator for Hamilton plumbers',
    description: 'Price a gas, electric or tankless water heater replacement in Hamilton, Ontario: heater, valve, copper, labour hours, markup and tax. Free, no signup.',
    heading: 'Water heater replacement calculator for Hamilton',
    intro: 'Price the heater, the valve and the copper for a Hamilton job here. If the venting or gas line has to change, add it as its own line before you quote.',
  },
  {
    slug: 'vancouver-hvac',
    citySlug: 'vancouver',
    tradeSlug: 'hvac',
    title: 'Furnace replacement calculator for Vancouver contractors',
    description: 'Price a gas furnace replacement in Vancouver, British Columbia: furnace, thermostat, duct, labour hours, markup and tax. Free for HVAC contractors, no signup.',
    heading: 'Furnace replacement calculator for Vancouver',
    intro: 'Size the furnace from a heat loss first, then price the equipment, thermostat, duct and labour for a Vancouver job here.',
    permit: {
      issuedBy: 'City of Vancouver, as a gas permit.',
      fee: '2027 rate: $69.00 for each replacement gas furnace.',
      rule: 'Replacing a heating appliance with one of the same fuel, type and capacity needs no mechanical permit. Switching fuel does.',
      sourceUrl: 'https://council.vancouver.ca/20261215/documents/r1f.pdf',
      ruleSourceUrl: 'https://vancouver.ca/home-property-development/mechanical-permit.aspx',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'kelowna-hvac',
    citySlug: 'kelowna',
    tradeSlug: 'hvac',
    title: 'Furnace replacement calculator for Kelowna contractors',
    description: 'Price a gas furnace replacement in Kelowna, British Columbia: furnace, thermostat, duct, labour hours, markup and tax. Free for HVAC contractors, no signup.',
    heading: 'Furnace replacement calculator for Kelowna',
    intro: 'Pick the furnace size, put in your labour rate and markup, and see what a Kelowna replacement comes to with BC tax.',
    permit: {
      issuedBy: 'City of Kelowna for a detached house on normal residential gas pressure. Technical Safety BC where the work is outside the City’s jurisdiction.',
      fee: '$75.00 to replace a gas appliance in a single family dwelling.',
      rule: 'If gas work starts before the permit is issued, the fee doubles.',
      sourceUrl: 'https://apps.kelowna.ca/CityPage/Docs/PDFs/Bylaws/Gas%20Bylaw%20No.%209316.pdf',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'winnipeg-general-carpenter',
    citySlug: 'winnipeg',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Winnipeg contractors',
    description: 'Price a basement finish in Winnipeg, Manitoba by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Winnipeg',
    intro: 'Price a Winnipeg basement by the square foot. The figure assumes an open layout, so add bedrooms, bulkheads and any bathroom as their own lines once you have walked the job.',
    permit: {
      issuedBy: 'City of Winnipeg, as a housing building permit.',
      fee: '2026 rate: $196.00 for each floor renovated, basement development included. Check the 2027 rate before you quote.',
      rule: 'An approved backwater valve must protect all new plumbing branches installed below grade.',
      sourceUrl: 'https://legacy.winnipeg.ca/finance/files/2026FeesandChargesSchedule.pdf',
      ruleSourceUrl: 'https://www.winnipeg.ca/media/6349',
      checked: '2026-12-30',
    },
  },
  {
    slug: 'regina-general-carpenter',
    citySlug: 'regina',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Regina contractors',
    description: 'Price a basement finish in Regina, Saskatchewan by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Regina',
    intro: 'Set the floor area of the Regina basement, check what moves the price, and hand the client a written total instead of a verbal number.',
    permit: {
      issuedBy: 'City of Regina, as a building permit.',
      fee: '$245.00 flat for a basement development.',
      rule: 'Framing is inspected after the mechanical and electrical rough-in and before insulation goes in.',
      sourceUrl: 'https://www.regina.ca/bylaws-permits-licences/building-demolition/building-demo-permits/residential/basement-development',
      checked: '2026-12-30',
    },
  },
  ...NEXT_PAGES.filter((p) => p.permit),
];

export const FIRST_BATCH_SLUGS: readonly string[] = FIRST_BATCH_PAGES.map((p) => p.slug);

export function getCityTradePage(slug: string): { page: CityTradePage; city: City; trade: CityTrade } | null {
  const page = FIRST_BATCH_PAGES.find((p) => p.slug === slug);
  if (!page) return null;
  const city = CITIES.find((c) => c.slug === page.citySlug);
  const trade = CITY_TRADES.find((t) => t.slug === page.tradeSlug);
  return city && trade ? { page, city, trade } : null;
}

/** The trial-CTA placement for a city page, e.g. calc-city-calgary-electrical. One placement per page, per PR #192. */
export const cityPlacement = (slug: string) => `calc-city-${slug}`;

/** The rendered city pages about one job, for the links on the calculators index and that job's page. */
export const cityPagesForJob = (jobSlug: string) =>
  FIRST_BATCH_PAGES.flatMap((p) => getCityTradePage(p.slug) ?? []).filter((c) => c.trade.jobSlug === jobSlug);

/** Where the opening figures really come from, worked out from the cost book so the page never claims a local price it lacks. */
export function cityPriceBasis(city: City): string {
  const diff = Math.round((getRegion(city.regionCode).materialFactor / getRegion(city.province).materialFactor - 1) * 100);
  const materials = diff === 0
    ? `Material prices are the same as for the rest of ${city.provinceName}`
    : `Material prices for ${city.name} start about ${Math.abs(diff)}% ${diff > 0 ? 'above' : 'below'} the ${city.provinceName} figure`;
  return `${materials}. The city adjustment is based on the hard-cost index in the Altus 2026 Canadian Cost Guide. The labour rate and tax are the ${city.provinceName} ones.`;
}
