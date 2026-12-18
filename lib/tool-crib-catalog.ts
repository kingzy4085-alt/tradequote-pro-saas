// The tools a contracting company usually supplies, so a new tool crib starts stocked instead of empty.
// Tradespeople carry their own small hand tools; the company supplies power tools, specialty and trade tools,
// test instruments, access equipment, site power and the safety and lockout gear. Shared by client and tests.

export interface CribTool {
  name: string;
  /** Typical recheck interval in months, for instruments and gear that are calibrated or retested. */
  recheckMonths?: number;
  /** Trades that use it. Missing means every trade. */
  trades?: readonly CribTrade[];
}

export type CribTrade = 'electrical' | 'plumbing' | 'hvac' | 'general';

export interface CribCategory {
  key: string;
  label: string;
  tools: readonly CribTool[];
}

const E: CribTrade[] = ['electrical'];
const PH: CribTrade[] = ['plumbing', 'hvac'];
const H: CribTrade[] = ['hvac'];

export const CRIB_CATALOG: readonly CribCategory[] = [
  {
    key: 'cordless',
    label: 'Cordless power tools',
    tools: [
      { name: 'Cordless hammer drill/driver, 18-20 V' },
      { name: 'Cordless impact driver, 18-20 V' },
      { name: 'Cordless rotary hammer, SDS-Plus' },
      { name: 'Cordless reciprocating saw' },
      { name: 'Cordless circular saw, 7-1/4 in' },
      { name: 'Cordless angle grinder, 4-1/2 in' },
      { name: 'Cordless oscillating multi-tool' },
      { name: 'Cordless jigsaw' },
      { name: 'Cordless portable band saw' },
      { name: 'Cordless work light' },
      { name: 'Battery pack, 18-20 V, 5 Ah' },
      { name: 'Battery charger, rapid' },
    ],
  },
  {
    key: 'heavy',
    label: 'Corded and heavy power tools',
    tools: [
      { name: 'Demolition / rotary hammer, SDS-Max' },
      { name: 'Core drill with stand' },
      { name: 'Magnetic drill press' },
      { name: 'Mitre saw, 10-12 in' },
      { name: 'Jobsite table saw' },
      { name: 'HEPA shop vacuum' },
      { name: 'Concrete cut-off saw', trades: ['general'] },
      { name: 'Powder-actuated fastening tool' },
    ],
  },
  {
    key: 'electrical',
    label: 'Electrical trade tools',
    tools: [
      { name: 'Hydraulic knockout set, 1/2-2 in', trades: E },
      { name: 'Hydraulic cable crimper with dies', trades: E },
      { name: 'EMT hand bender, 1/2 in', trades: E },
      { name: 'EMT hand bender, 3/4 in', trades: E },
      { name: 'EMT hand bender, 1 in', trades: E },
      { name: 'Electric conduit bender, 1-1/4 to 2 in', trades: E },
      { name: 'Steel fish tape, 100 ft', trades: E },
      { name: 'Fish stick / glow rod kit', trades: E },
      { name: 'Cable puller (tugger) with rope', trades: E },
      { name: 'Ratcheting cable cutter', trades: E },
      { name: 'Cable reel jacks and spindle', trades: E },
      { name: 'Label printer', trades: E },
    ],
  },
  {
    key: 'mechanical',
    label: 'Plumbing and HVAC trade tools',
    tools: [
      { name: 'Press tool with copper jaws, 1/2-2 in', trades: PH },
      { name: 'PEX expansion tool with heads', trades: ['plumbing'] },
      { name: 'Pipe threader with dies, 1/2-2 in', trades: PH },
      { name: 'Drain cleaning machine', trades: ['plumbing'] },
      { name: 'Pipe wrench, 24 in', trades: PH },
      { name: 'Pipe wrench, 36 in', trades: PH },
      { name: 'Brazing / soldering torch kit', trades: PH },
      { name: 'Vacuum pump, 2-stage', trades: H },
      { name: 'Refrigerant recovery machine', trades: H },
      { name: 'Digital manifold gauge set', trades: H, recheckMonths: 12 },
      { name: 'Refrigerant scale', trades: H, recheckMonths: 12 },
      { name: 'Flaring and swaging tool kit', trades: H },
    ],
  },
  {
    key: 'test',
    label: 'Test and measuring instruments',
    tools: [
      { name: 'Digital multimeter, CAT III/IV', recheckMonths: 12 },
      { name: 'Clamp meter, true RMS', recheckMonths: 12 },
      { name: 'Two-pole voltage tester (for zero-energy checks)', recheckMonths: 12, trades: E },
      { name: 'Proving unit for voltage testers', recheckMonths: 12, trades: E },
      { name: 'Insulation resistance tester (megger)', recheckMonths: 12, trades: E },
      { name: 'Non-contact voltage tester (not for zero-energy checks)' },
      { name: 'Circuit breaker finder / tracer', trades: E },
      { name: 'Receptacle / GFCI tester', trades: E },
      { name: 'Thermal imaging camera' },
      { name: 'Combustion analyzer', trades: H, recheckMonths: 12 },
      { name: "Four-gas detector (bump test before each day's use; calibrate on the maker's schedule)" },
      { name: 'Torque wrench', recheckMonths: 12 },
      { name: 'Self-levelling cross-line laser' },
      { name: 'Rotary laser level with receiver' },
      { name: 'Laser distance measure' },
    ],
  },
  {
    key: 'access',
    label: 'Ladders, access and lifting',
    tools: [
      { name: 'Fibreglass step ladder, 6 ft' },
      { name: 'Fibreglass step ladder, 8 ft' },
      { name: 'Fibreglass step ladder, 10 ft' },
      { name: 'Fibreglass extension ladder, 24 ft' },
      { name: 'Fibreglass extension ladder, 28 ft' },
      { name: 'Platform ladder' },
      { name: 'Rolling (Baker) scaffold' },
      { name: 'Material lift' },
      { name: 'Chain hoist, 1 ton' },
      { name: 'Come-along, 2 ton' },
      { name: 'Pipe / material cart' },
    ],
  },
  {
    key: 'site-power',
    label: 'Site power and lighting',
    tools: [
      { name: 'Portable generator' },
      { name: 'Temporary power distribution box (spider box)' },
      { name: 'Extension cord, 12/3, 50 ft' },
      { name: 'Extension cord, 12/3, 100 ft' },
      { name: 'Portable GFCI cord set' },
      { name: 'LED work light on stand' },
      { name: 'Temporary string lighting, 100 ft' },
      { name: 'Construction heater' },
    ],
  },
  {
    key: 'safety',
    label: 'Safety and lockout gear',
    tools: [
      { name: 'Group lockout box' },
      { name: 'Lockout padlocks, keyed different, set of 6' },
      { name: 'Lockout hasps' },
      { name: 'Circuit breaker lockout kit', trades: E },
      { name: 'Valve lockout kit', trades: PH },
      { name: 'Danger tags, pack' },
      { name: 'Arc-flash suit and hood, rated', trades: E },
      { name: 'Insulating rubber gloves, class __, with leather protectors (air test before each use)', recheckMonths: 6, trades: E },
      { name: 'Insulated hot stick', recheckMonths: 12, trades: E },
      { name: 'Full-body fall arrest harness (inspect before each use)', recheckMonths: 12 },
      { name: 'Self-retracting lifeline (inspect before each use)', recheckMonths: 12 },
      { name: 'Shock-absorbing lanyard (inspect before each use)', recheckMonths: 12 },
      { name: 'First aid kit' },
      { name: 'Fire extinguisher, ABC (monthly visual check)', recheckMonths: 12 },
      { name: 'Barricade stands and danger tape' },
    ],
  },
];

export const CRIB_TOOL_COUNT = CRIB_CATALOG.reduce((n, c) => n + c.tools.length, 0);

/** The note a stocked tool starts with. Recheck intervals are typical figures, not a rule: the company's program decides. */
export function cribNote(tool: CribTool): string {
  const base = 'Added from the starter list.';
  return tool.recheckMonths ? `${base} Typical formal recheck every ${tool.recheckMonths} months; the maker's instructions and the company's program decide. Set the real date with "Next calibration date".` : base;
}

/** Tool numbers like TC-001 that are not used yet, after the highest one already in the crib. */
export function nextToolNumbers(existing: readonly (string | null | undefined)[], count: number, prefix = 'TC-'): string[] {
  const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${esc}(\\d+)$`, 'i');
  const highest = existing.reduce((max, n) => {
    const m = String(n ?? '').trim().match(pattern);
    return m ? Math.max(max, Number(m[1])) : max;
  }, 0);
  return Array.from({ length: count }, (_, i) => `${prefix}${String(highest + i + 1).padStart(3, '0')}`);
}
