// City x trade calculator pages, generated from data.
//
// The city list is not invented: every city here is a metro pricing region that already exists in
// lib/costbook/regions.ts (REGIONS), so the calculator on each page can open on that city's own
// region code and price with that region's material factor. Quebec cities (Montreal, Quebec City)
// are deliberately excluded — there is no French copy yet, and Quebec leads are not contacted
// until there is. Do not add a QC city to this file until that changes.
//
// Rollout is staged: CITY_TRADE_PAGES is the full matrix, FIRST_BATCH_SLUGS is what actually
// renders (generateStaticParams in city/[slug]/page.tsx). Adding a page later is one slug in
// FIRST_BATCH_SLUGS plus a hand-written entry in FIRST_BATCH_PAGES — no new route code.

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
  /** Hand-written local intro. Generic trade/work wording only — no local statistics, no typed-in prices. */
  intro: string;
}

/** The full rollout matrix: every city x every trade. 20 cities x 4 trades = 80 pages, Quebec excluded. */
export const CITY_TRADE_PAGES: readonly { slug: string; city: City; trade: CityTrade }[] = CITIES.flatMap((city) =>
  CITY_TRADES.map((trade) => ({ slug: `${city.slug}-${trade.slug}`, city, trade })),
);

/** First batch: 8 hand-written pages. Everything else in the matrix stays unrendered until its intro is written. */
export const FIRST_BATCH_PAGES: readonly CityTradePage[] = [
  {
    slug: 'calgary-electrical',
    citySlug: 'calgary',
    tradeSlug: 'electrical',
    title: 'Electrical quote calculator for Calgary contractors',
    description: 'Price a 200 A service upgrade and other electrical work in Calgary, Alberta: materials, labour hours, markup and tax, worked out live. Free, no signup.',
    heading: 'Electrical calculator for Calgary',
    intro: 'Calgary electrical contractors: price the job before you leave the site. Set the size of the work and this calculator works out the material list, labour hours, your markup and Alberta tax for a Calgary job — then, in Scope Iron, that price becomes a proposal your client signs on their phone.',
  },
  {
    slug: 'edmonton-electrical',
    citySlug: 'edmonton',
    tradeSlug: 'electrical',
    title: 'Electrical quote calculator for Edmonton contractors',
    description: 'Price a 200 A service upgrade and other electrical work in Edmonton, Alberta: materials, labour hours, markup and tax, worked out live. Free, no signup.',
    heading: 'Electrical calculator for Edmonton',
    intro: 'Edmonton electrical contractors: the same service upgrades, panel changes and EV charger installs, priced for Edmonton instead of a national average. Set the job size, your labour rate and your markup, and check the total before you send the quote.',
  },
  {
    slug: 'toronto-plumbing',
    citySlug: 'toronto',
    tradeSlug: 'plumbing',
    title: 'Plumbing quote calculator for Toronto contractors',
    description: 'Price a water heater replacement and other plumbing work in Toronto, Ontario: materials, labour hours, markup and tax, worked out live. Free, no signup.',
    heading: 'Plumbing calculator for Toronto',
    intro: 'Toronto plumbing contractors: price a water heater replacement for a Toronto home with Ontario tax, your own labour rate and your own markup — not a flat national number. Change the heater type and size and the material list and hours move with it.',
  },
  {
    slug: 'hamilton-plumbing',
    citySlug: 'hamilton',
    tradeSlug: 'plumbing',
    title: 'Plumbing quote calculator for Hamilton contractors',
    description: 'Price a water heater replacement and other plumbing work in Hamilton, Ontario: materials, labour hours, markup and tax, worked out live. Free, no signup.',
    heading: 'Plumbing calculator for Hamilton',
    intro: 'Hamilton plumbing contractors: Hamilton has its own pricing region in the calculator, separate from Toronto, so the material figures start from Hamilton pricing rather than a GTA blend. Price the heater, the valve and the copper here, then add venting or a gas line change as its own line before you quote.',
  },
  {
    slug: 'vancouver-hvac',
    citySlug: 'vancouver',
    tradeSlug: 'hvac',
    title: 'HVAC quote calculator for Vancouver contractors',
    description: 'Price a furnace replacement and other HVAC work in Vancouver, British Columbia: equipment, labour hours, markup and tax, worked out live. Free, no signup.',
    heading: 'HVAC calculator for Vancouver',
    intro: 'Vancouver HVAC contractors: size the furnace from a heat loss, then price the equipment, thermostat and duct work for a Vancouver job with British Columbia tax. The calculator opens on Vancouver pricing — change the size and the equipment and labour move with it.',
  },
  {
    slug: 'kelowna-hvac',
    citySlug: 'kelowna',
    tradeSlug: 'hvac',
    title: 'HVAC quote calculator for Kelowna contractors',
    description: 'Price a furnace replacement and other HVAC work in Kelowna, British Columbia: equipment, labour hours, markup and tax, worked out live. Free, no signup.',
    heading: 'HVAC calculator for Kelowna',
    intro: 'Kelowna HVAC contractors: Kelowna is its own pricing region in the calculator, not a Vancouver stand-in. Price a furnace replacement with your labour rate and markup, and use the heat loss and furnace sizing calculators linked below before you settle on an equipment size.',
  },
  {
    slug: 'winnipeg-general-carpenter',
    citySlug: 'winnipeg',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Winnipeg contractors',
    description: 'Price a basement finish in Winnipeg, Manitoba by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'General carpenter calculator for Winnipeg',
    intro: 'Winnipeg general carpenter contractors: price a basement finish by the square foot with Manitoba tax, your labour rate and your markup. The figure assumes an open layout — add bedrooms, bulkheads and any bathroom as separate lines once you have walked the job.',
  },
  {
    slug: 'regina-general-carpenter',
    citySlug: 'regina',
    tradeSlug: 'general-carpenter',
    title: 'Basement finishing calculator for Regina contractors',
    description: 'Price a basement finish in Regina, Saskatchewan by square foot: framing, insulation, wiring, drywall, paint, flooring, labour and tax. Free, no signup.',
    heading: 'General carpenter calculator for Regina',
    intro: 'Regina general carpenter contractors: Regina has its own pricing region in the calculator, so a basement finish is priced from Regina figures with Saskatchewan tax. Set the floor area, check what changes the price below, and turn the total into a signed proposal instead of a verbal number.',
  },
] as const;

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
