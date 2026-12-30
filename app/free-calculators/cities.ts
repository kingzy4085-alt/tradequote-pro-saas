// City x trade calculator pages, generated from data.
//
// The city list is not invented: every city here is a metro pricing region that already exists in
// lib/costbook/regions.ts (REGIONS), so the calculator on each page can open on that city's own
// region code and price with that region's material factor. Quebec cities (Montreal, Quebec City)
// are deliberately excluded: there is no French copy yet, and Quebec leads are not contacted
// until there is. Do not add a QC city to this file until that changes.
//
// Rollout is staged: CITY_TRADE_PAGES is the full matrix, FIRST_BATCH_PAGES is what actually
// renders (generateStaticParams in city/[slug]/page.tsx). Adding a page later is one hand-written
// entry in FIRST_BATCH_PAGES, with no new route code.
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
}

/** The full rollout matrix: every city x every trade. 20 cities x 4 trades = 80 pages, Quebec excluded. */
export const CITY_TRADE_PAGES: readonly { slug: string; city: City; trade: CityTrade }[] = CITIES.flatMap((city) =>
  CITY_TRADES.map((trade) => ({ slug: `${city.slug}-${trade.slug}`, city, trade })),
);

/**
 * First batch: 8 hand-written pages. Everything else in the matrix stays unrendered until its intro is written.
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
  },
  {
    slug: 'edmonton-electrical',
    citySlug: 'edmonton',
    tradeSlug: 'electrical',
    title: '200 A service upgrade calculator for Edmonton contractors',
    description: 'Price a 200 A service upgrade in Edmonton, Alberta: loadcentre, meter socket, copper, labour hours, markup and tax. Free for electrical contractors, no signup.',
    heading: '200 A service upgrade calculator for Edmonton',
    intro: 'Quoting a service upgrade in Edmonton? Start from the material list and hours below, put in your own rate, and check the total before you send it.',
  },
  {
    slug: 'toronto-plumbing',
    citySlug: 'toronto',
    tradeSlug: 'plumbing',
    title: 'Water heater replacement calculator for Toronto plumbers',
    description: 'Price a gas, electric or tankless water heater replacement in Toronto, Ontario: heater, valve, copper, labour hours, markup and tax. Free, no signup.',
    heading: 'Water heater replacement calculator for Toronto',
    intro: 'Price a Toronto water heater swap with your own labour rate and markup. Change the heater type and the materials and hours change with it.',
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
  },
  {
    slug: 'kelowna-hvac',
    citySlug: 'kelowna',
    tradeSlug: 'hvac',
    title: 'Furnace replacement calculator for Kelowna contractors',
    description: 'Price a gas furnace replacement in Kelowna, British Columbia: furnace, thermostat, duct, labour hours, markup and tax. Free for HVAC contractors, no signup.',
    heading: 'Furnace replacement calculator for Kelowna',
    intro: 'Pick the furnace size, put in your labour rate and markup, and see what a Kelowna replacement comes to with BC tax.',
  },
  {
    slug: 'winnipeg-general-carpenter',
    citySlug: 'winnipeg',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Winnipeg contractors',
    description: 'Price a basement finish in Winnipeg, Manitoba by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Winnipeg',
    intro: 'Price a Winnipeg basement by the square foot. The figure assumes an open layout, so add bedrooms, bulkheads and any bathroom as their own lines once you have walked the job.',
  },
  {
    slug: 'regina-general-carpenter',
    citySlug: 'regina',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Regina contractors',
    description: 'Price a basement finish in Regina, Saskatchewan by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'Basement finishing calculator for Regina',
    intro: 'Set the floor area of the Regina basement, check what moves the price, and hand the client a written total instead of a verbal number.',
  },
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
  return `${materials}. The labour rate and tax are the ${city.provinceName} ones.`;
}
