// The jobs the quote builder and the demo start from. A template names a calculator when one exists
// (and the input field the job size drives), and always carries a typical list of takeoff lines built
// from the shared catalog codes, so it works whatever the calculators and prices are today.
import type { CalcInput } from '@/lib/calc/types';
import type { LabourClass } from '@/lib/costbook';

export interface ScaledLine {
  /** A catalog code from CORE_ITEMS. */
  code: string;
  /** Quantity = fixed + per x job size, rounded up. */
  fixed?: number;
  per?: number;
}

export interface TemplatePart {
  label: string;
  /** Used instead of `lines` when the calculator exists and has the `scaleKey` field, which must be in the unit of `scale`. */
  calc?: { id: string; input: CalcInput; scaleKey: string };
  lines: ScaledLine[];
}

export interface JobTemplate {
  id: string;
  name: string;
  blurb: string;
  icon: 'plug' | 'battery' | 'home' | 'bulb' | 'panel' | 'flame' | 'snow' | 'drop';
  /** One of the four trades we sell to. Also decides how the province taxes the job. */
  trade: 'electrical' | 'plumbing' | 'hvac' | 'carpentry';
  labourClass: LabourClass;
  defaultRegion: string;
  defaultMarkup: number;
  scale: { label: string; unit: string; min: number; max: number; step: number; default: number };
  /** A choice of main equipment. Its lines come first in the takeoff. */
  option?: { label: string; default: string; choices: { id: string; name: string; lines: ScaledLine[] }[] };
  parts: TemplatePart[];
}

export const JOB_TEMPLATES: readonly JobTemplate[] = [
  {
    id: 'service-200a',
    name: '200 A service upgrade',
    blurb: 'New 200 A loadcentre, meter socket, grounding and feeder.',
    icon: 'plug',
    trade: 'electrical',
    labourClass: 'electrician',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'Feeder run', unit: 'm', min: 4, max: 40, step: 1, default: 12 },
    parts: [
      {
        label: 'Service equipment and feeder',
        lines: [
          { code: 'PANEL-200A', fixed: 1 },
          { code: 'METER-200A', fixed: 1 },
          { code: 'CU-RW90-2/0', per: 3 },
          { code: 'CU-BARE-6', fixed: 6 },
          { code: 'EMT-2', per: 1 },
          { code: 'EMT-CONN-2', fixed: 4 },
          { code: 'GROUND-ROD', fixed: 2 },
          { code: 'BKR-2P-60A', fixed: 1 },
          { code: 'BKR-2P-30A', fixed: 1 },
          { code: 'BKR-1P-15A', fixed: 8 },
          { code: 'BKR-1P-20A', fixed: 6 },
        ],
      },
    ],
  },
  {
    id: 'ev-charger',
    name: 'EV charger install',
    blurb: 'Level 2 charger on its own 60 A circuit from the panel.',
    icon: 'battery',
    trade: 'electrical',
    labourClass: 'electrician',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'Run from the panel', unit: 'm', min: 3, max: 45, step: 1, default: 15 },
    parts: [
      {
        label: 'Charger circuit',
        lines: [
          { code: 'EVSE-L2-48A', fixed: 1 },
          { code: 'BKR-2P-60A', fixed: 1 },
          { code: 'NMD90-6-3', per: 1 },
          { code: 'EMT-1', per: 0.4 },
          { code: 'EMT-CONN-1', fixed: 2 },
          { code: 'BOX-4SQ', fixed: 1 },
        ],
      },
    ],
  },
  {
    id: 'basement-finish',
    name: 'Basement finish',
    blurb: 'Framing, insulation, wiring, drywall, paint and flooring.',
    icon: 'home',
    trade: 'carpentry',
    labourClass: 'carpenter',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'Floor area', unit: 'sq ft', min: 400, max: 1800, step: 50, default: 800 },
    parts: [
      {
        label: 'Framing and insulation',
        lines: [
          { code: 'LUMBER-2X4-8', per: 0.4 },
          { code: 'NAILS-FRAMING', fixed: 1 },
          { code: 'INSUL-BATT-R20', per: 1.1 },
          { code: 'POLY-6MIL', per: 1.1 },
        ],
      },
      {
        label: 'Electrical',
        // Not the residential wiring calculator: it is for a whole house in m², with a kitchen, bathrooms and bedrooms.
        lines: [
          { code: 'NMD90-14-2', per: 0.3 },
          { code: 'BOX-DEVICE', per: 0.03 },
          { code: 'REC-15A-TR', per: 0.02 },
          { code: 'SW-SP', per: 0.004 },
          { code: 'POT-4IN', per: 0.02 },
          { code: 'PLATE', per: 0.025 },
          { code: 'BKR-AFCI-15A', per: 0.003 },
          { code: 'SMOKE-CO-AC', fixed: 1 },
        ],
      },
      {
        label: 'Drywall',
        lines: [
          { code: 'DRYWALL-1/2-4X8', per: 0.07 },
          { code: 'MUD-17L', per: 0.006 },
          { code: 'TAPE-PAPER', per: 0.002 },
          { code: 'CORNER-BEAD', per: 0.012 },
          { code: 'SCREWS-DRYWALL', per: 0.003 },
        ],
      },
      {
        label: 'Paint and flooring',
        lines: [
          { code: 'PRIMER', per: 0.004 },
          { code: 'PAINT-INT', per: 0.006 },
          { code: 'FLOOR-LVP', per: 1.05 },
          { code: 'UNDERLAY-FOAM', per: 1.05 },
        ],
      },
    ],
  },
  {
    id: 'pot-light-retrofit',
    name: 'Pot-light retrofit',
    blurb: 'LED pot lights cut into finished ceilings, with a dimmer.',
    icon: 'bulb',
    trade: 'electrical',
    labourClass: 'electrician',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'Lights', unit: 'lights', min: 4, max: 40, step: 1, default: 10 },
    parts: [
      {
        label: 'Lighting',
        lines: [
          { code: 'POT-4IN', per: 1 },
          { code: 'NMD90-14-2', per: 4.5 },
          { code: 'SW-DIMMER', fixed: 1, per: 0.1 },
          { code: 'PLATE', fixed: 1 },
          { code: 'MUD-17L', fixed: 1 },
          { code: 'PAINT-CEILING', fixed: 1 },
        ],
      },
    ],
  },
  {
    id: 'panel-change',
    name: 'Panel change',
    blurb: 'Swap an old panel for a new 200 A loadcentre, circuit by circuit.',
    icon: 'panel',
    trade: 'electrical',
    labourClass: 'electrician',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'Circuits', unit: 'circuits', min: 10, max: 40, step: 1, default: 24 },
    parts: [
      {
        label: 'Panel and breakers',
        lines: [
          { code: 'PANEL-200A', fixed: 1 },
          { code: 'BKR-1P-15A', per: 0.45 },
          { code: 'BKR-1P-20A', per: 0.2 },
          { code: 'BKR-AFCI-15A', per: 0.15 },
          { code: 'BKR-2P-30A', fixed: 1 },
          { code: 'BKR-2P-40A', fixed: 1 },
          { code: 'CU-RW90-6', fixed: 4 },
          { code: 'CU-BARE-6', fixed: 3 },
          { code: 'EMT-CONN-3/4', per: 0.25 },
        ],
      },
    ],
  },
  {
    id: 'furnace-replacement',
    name: 'Furnace replacement',
    blurb: 'High-efficiency gas furnace swap with a new thermostat.',
    icon: 'flame',
    trade: 'hvac',
    labourClass: 'hvac_mechanic',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'New 6 in duct', unit: 'ft', min: 0, max: 60, step: 5, default: 10 },
    option: {
      label: 'Furnace size',
      default: '80k',
      choices: [
        { id: '60k', name: '60,000 BTU/h', lines: [{ code: 'FURNACE-60K', fixed: 1 }] },
        { id: '80k', name: '80,000 BTU/h', lines: [{ code: 'FURNACE-80K', fixed: 1 }] },
        { id: '100k', name: '100,000 BTU/h', lines: [{ code: 'FURNACE-100K', fixed: 1 }] },
      ],
    },
    parts: [{ label: 'Furnace and controls', lines: [{ code: 'THERMOSTAT', fixed: 1 }, { code: 'DUCT-6IN', per: 1 }] }],
  },
  {
    id: 'heat-pump',
    name: 'Heat pump install',
    blurb: 'Cold-climate heat pump and coil added to an existing furnace.',
    icon: 'snow',
    trade: 'hvac',
    labourClass: 'hvac_mechanic',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'Circuit to the outdoor unit', unit: 'm', min: 3, max: 30, step: 1, default: 12 },
    option: {
      label: 'Heat pump size',
      default: '2t',
      choices: [
        { id: '2t', name: '2 ton', lines: [{ code: 'HP-2T', fixed: 1 }] },
        { id: '3t', name: '3 ton', lines: [{ code: 'HP-3T', fixed: 1 }] },
      ],
    },
    parts: [
      {
        label: 'Heat pump, line set and circuit',
        lines: [
          { code: 'LINESET-25FT', fixed: 1 },
          { code: 'THERMOSTAT', fixed: 1 },
          { code: 'BKR-2P-40A', fixed: 1 },
          { code: 'NMD90-8-3', per: 1 },
          { code: 'DISC-60A-NF', fixed: 1 },
        ],
      },
    ],
  },
  {
    id: 'water-heater',
    name: 'Water heater replacement',
    blurb: 'Gas tank, electric tank or tankless, with new shut-off and copper.',
    icon: 'drop',
    trade: 'plumbing',
    labourClass: 'plumber',
    defaultRegion: 'SK',
    defaultMarkup: 20,
    scale: { label: 'New 3/4 in copper', unit: 'ft', min: 0, max: 60, step: 2, default: 10 },
    option: {
      label: 'Heater type',
      default: 'gas-tank',
      choices: [
        { id: 'gas-tank', name: 'Gas tank, 40 gal', lines: [{ code: 'WH-GAS-40', fixed: 1 }] },
        { id: 'electric-tank', name: 'Electric tank, 50 gal', lines: [{ code: 'WH-ELEC-50', fixed: 1 }] },
        { id: 'tankless', name: 'Gas tankless, 199,000 BTU/h', lines: [{ code: 'WH-TANKLESS', fixed: 1 }] },
      ],
    },
    parts: [{ label: 'Heater and connections', lines: [{ code: 'VALVE-BALL-3-4', fixed: 1 }, { code: 'CU-PIPE-3/4', per: 1 }] }],
  },
];

export function getTemplate(id: string): JobTemplate {
  return JOB_TEMPLATES.find((t) => t.id === id) ?? JOB_TEMPLATES[0];
}
