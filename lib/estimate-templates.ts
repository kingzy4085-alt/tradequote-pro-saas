// The built-in jobs "Start from template" offers. A seed is a list of cost book codes and quantities, never
// prices: the server prices it for the company's province when it is used. Every word in a seed can reach the
// client on the proposal, so nothing here may claim the work meets a code or has passed an inspection.
import { getTemplate } from '@/components/marketing/job-templates';
import { templateTakeoff } from '@/components/marketing/quote-math';
import { priceTakeoff, toEstimateLines, type CompanyPrice, type LabourClass, type TakeoffLine } from '@/lib/costbook';
import type { EstimateLine } from '@/lib/estimate-math';
import { withPermitLine } from '@/lib/industrial';
import type { TradeId } from '@/lib/starter-estimate';

interface SeedBase {
  id: string;
  trade: TradeId;
  labourClass: LabourClass;
  /** Becomes the estimate's title. */
  name: string;
  /** What the quantities assume, shown on the picker. */
  blurb: string;
  /** Copied to the estimate's scope, which the proposal shows the client. No quantities: those get edited. */
  scope: string;
}
/** Either a public quote tool's job at one size, so the lines match that tool, plus any `extra` lines, or its own list. */
export type EstimateSeed = SeedBase & ({ job: string; size: number; extra?: readonly SeedLine[] } | { lines: readonly SeedLine[] });
type SeedLine =
  | readonly [code: string, quantity: number, description?: string]
  /** Hours the cost book has no code for, or a part it cannot price: no hours means the $0 warning shows. */
  | { description: string; quantity: number; unit: string; hours: number };

const scope = (work: string, notIncluded: string) => `${work}\n\nNot included: permit and inspection fees unless priced below, ${notIncluded}.`;
/** A part the job needs and the cost book has no price for. It stays at $0, so "Create proposal" warns until it is priced or deleted. */
const unpriced = (part: string): SeedLine => ({ description: part, quantity: 1, unit: 'lot', hours: 0 });

export const ESTIMATE_SEEDS: readonly EstimateSeed[] = [
  {
    id: 'service-200a',
    trade: 'electrical',
    labourClass: 'electrician',
    name: '200 A service upgrade',
    blurb: '12 m feeder, new panel, meter socket and breakers',
    scope: scope('Supply and install a 200 A panel, meter socket, feeder, grounding and the breakers listed.', 'utility company fees, ground plates and repairs to walls or finishes'),
    job: 'service-200a',
    size: 12,
    extra: [unpriced('Service mast parts, overhead service only')],
  },
  {
    id: 'panel-swap',
    trade: 'electrical',
    labourClass: 'electrician',
    name: 'Panel swap',
    blurb: '24 circuits moved to a new 200 A panel. The existing 200 A service stays',
    scope: scope('Replace the existing panel with a new 200 A panel and breakers, and reconnect the existing circuits.', 'a larger service, service conductors, the meter socket, utility company fees, repairs to existing wiring and repairs to walls or finishes'),
    job: 'panel-change',
    size: 24,
  },
  {
    id: 'basement-rough-in',
    trade: 'electrical',
    labourClass: 'electrician',
    name: 'Basement rough-in',
    blurb: '800 sq ft, cable, boxes and breakers only',
    scope: scope('Rough in the basement wiring: cable, device boxes, ceiling boxes and breakers, ready for devices and fixtures.', 'receptacles, switches, cover plates, light fixtures, heating, smoke and CO alarms, and drywall'),
    lines: [
      ['NMD90-14-2', 240],
      ['NMD90-14-3', 15],
      ['BOX-DEVICE', 24],
      ['BOX-OCTAGON', 4],
      // Priced per staple, and the cost book's own wording would read as 250 packs
      ['STAPLE-NMD-300', 250, 'NMD cable staples'],
      ['BKR-AFCI-15A', 3],
      ['BKR-1P-15A', 1],
    ],
  },
  {
    id: 'hot-tub',
    trade: 'electrical',
    labourClass: 'electrician',
    name: 'Hot tub circuit',
    blurb: '50 A circuit, 15 m run. Delete the 50 A breaker if you price a GFCI breaker, or the disconnect if you price a spa panel',
    scope: scope('Supply and install a 50 A circuit to the hot tub with an outdoor disconnect, bonding and the final connection.', 'the hot tub, trenching and repairs to walls or finishes'),
    lines: [
      ['BKR-2P-50A', 1],
      ['TECK90-6-3', 15],
      ['DISC-60A-NF', 1],
      ['CU-BARE-6', 6],
      unpriced('50 A GFCI breaker or spa panel'),
      unpriced('Teck connectors'),
      unpriced('Flexible conduit and fittings at the hot tub'),
      { description: 'Bonding at the hot tub (labour only)', quantity: 1, unit: 'lot', hours: 1 },
      { description: 'Final connection and testing at the hot tub (labour only)', quantity: 1, unit: 'lot', hours: 1.5 },
    ],
  },
  {
    id: 'ev-charger',
    trade: 'electrical',
    labourClass: 'electrician',
    name: 'EV charger install',
    blurb: 'Level 2 charger, 60 A circuit, 15 m run',
    scope: scope('Supply and install a Level 2 EV charger on its own 60 A circuit from the panel.', 'load management equipment, a panel or service upgrade, trenching and repairs to walls or finishes'),
    job: 'ev-charger',
    size: 15,
  },
  {
    id: 'shop-garage',
    trade: 'electrical',
    labourClass: 'electrician',
    name: 'Shop or garage wiring',
    blurb: '60 A subpanel, 20 m feeder, lights, receptacles and a 50 A outlet',
    scope: scope('Supply and install a 60 A feeder and subpanel to the shop or garage, with the lighting, receptacles and 50 A outlet listed.', 'trenching, ground plates, heating, door openers and repairs to walls or finishes'),
    lines: [
      ['LC-100A-SUB-12SP', 1],
      ['BKR-2P-60A', 1],
      ['TECK90-6-3', 20],
      ['GROUND-ROD', 2],
      ['CU-BARE-6', 6],
      ['BKR-1P-20A', 3],
      ['BKR-1P-15A', 2],
      ['NMD90-12-2', 60],
      ['NMD90-14-2', 40],
      ['BOX-DEVICE', 13],
      ['REC-20A-TR', 8],
      ['REC-GFCI-20A', 2],
      ['SW-SP', 2],
      ['PLATE', 10],
      ['BKR-2P-50A', 1],
      ['NMD90-6-3', 6],
      ['BOX-SQ-4-11-16-STL', 1],
      ['REC-14-50R', 1],
      ['STRIP-4FT-LED', 6],
      ['LED-WALLPACK', 1],
      unpriced('Teck connectors'),
    ],
  },
];

export const getSeed = (id: string) => ESTIMATE_SEEDS.find((s) => s.id === id);

function seedTakeoff(seed: EstimateSeed): TakeoffLine[] {
  const own = ('job' in seed ? (seed.extra ?? []) : seed.lines).map((l) =>
    'hours' in l
      ? { description: l.description, quantity: l.quantity, unit: l.unit, materialUnitCost: 0, labourHoursPerUnit: l.hours }
      : { code: l[0], description: l[2] ?? '', quantity: l[1], unit: '' }
  );
  return 'job' in seed ? [...templateTakeoff(getTemplate(seed.job), seed.size).flatMap((part) => part.lines), ...own] : own;
}

/** The seed's estimate lines: the company's own price where it saved one, the province's reference price otherwise. */
export function seedLines(seed: EstimateSeed, province: string, companyPrices: CompanyPrice[] = []): EstimateLine[] {
  const lines = toEstimateLines(priceTakeoff(seedTakeoff(seed), { region: province, companyPrices }));
  // The permit wording is electrical; another trade lists its own permit as a line
  return seed.trade === 'electrical' ? withPermitLine(lines, province) : lines;
}
