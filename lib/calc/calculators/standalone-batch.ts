// Calculators recovered from the standalone engine (src-reconcile/calculators) and lib/calc/trade-calculators.ts.
// Only the ones that are geometry or arithmetic are here. Where the original hid a rule of thumb, it is now a
// field the contractor can change. Those that sized from a built-in code table (gas pipe, vents, storm leaders,
// grounding conductors, combustion air, feeders) were left out: lib/calc embeds no code tables.
import { AHJ_CHECK_LINE, boolField, ceil, compact, core, fmt, free, numField, readFields, round, selField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

type Read = ReturnType<typeof readFields>;

function make(def: Omit<Calculator, 'run'>, work: (p: Read, warnings: string[]) => Omit<CalcResult, 'warnings'>): Calculator {
  return {
    ...def,
    run(input: CalcInput): CalcResult {
      const warnings: string[] = [];
      const out = work(readFields(input, def.fields, warnings), warnings);
      return { ...out, warnings };
    },
  };
}

const spacingField = (def: string): CalcField => selField('spacing', 'Spacing on centre', def, [['12', '12 in'], ['16', '16 in'], ['24', '24 in']]);

// ---------- Carpentry ----------
export const deckFraming = make(
  {
    id: 'deck-framing', name: 'Deck framing and decking takeoff', trade: 'carpentry', category: 'Building takeoff',
    summary: 'Counts joists, rim stock, decking boards and footings for a rectangular deck.',
    keywords: ['deck', 'joists', 'decking', 'footings', 'pressure treated', 'patio'],
    fields: [
      numField('lengthFt', 'Deck length (along the house)', 'ft', 20, 4, 100, 0.5),
      numField('depthFt', 'Deck depth (joist direction)', 'ft', 12, 4, 40, 0.5),
      spacingField('16'),
      numField('boardIn', 'Decking board width plus gap', 'in', 5.625, 3, 12, 0.125),
      numField('footingFt', 'Footing spacing along the beam', 'ft', 8, 4, 12, 0.5),
      numField('waste', 'Waste', '%', 10, 0, 30, 1),
    ],
  },
  (p, warnings) => {
    const L = p.n('lengthFt'), D = p.n('depthFt'), w = 1 + p.n('waste') / 100;
    const joists = ceil((L * 12) / Number(p.s('spacing'))) + 1;
    const rimFt = round(2 * (L + D) * w, 1);
    const boardFt = round(ceil((D * 12) / p.n('boardIn')) * L * w, 1);
    const footings = ceil(L / p.n('footingFt')) + 1;
    warnings.push('Counts one beam line. Joist, beam and footing sizes, guards and stairs need span tables or a designer, and most decks need a permit.');
    return {
      summary: [
        { label: 'Joists', value: `${joists} at ${fmt(D)} ft`, emphasis: true },
        { label: 'Decking', value: `${fmt(boardFt, 0)} lin ft` },
        { label: 'Footings', value: String(footings) },
        { label: 'Deck area', value: `${fmt(L * D, 0)} sq ft` },
      ],
      values: values({ joists, rim_ft: rimFt, decking_ft: boardFt, footings, area_sqft: round(L * D, 1) }),
      takeoff: compact([
        free(`Pressure-treated deck joist, ${fmt(D)} ft`, joists, 'ea', { labourClass: 'carpenter' }),
        free('Pressure-treated rim and ledger stock', rimFt, 'ft', { labourClass: 'carpenter' }),
        free('Decking boards', boardFt, 'ft', { labourClass: 'carpenter' }),
        free('Deck footing, complete', footings, 'ea', { labourClass: 'labourer' }),
      ]),
      references: ['Geometry only; size members and footings from the span tables your province adopts'],
    };
  }
);

export const roofFraming = make(
  {
    id: 'roof-framing', name: 'Roof rafter and sheathing takeoff', trade: 'carpentry', category: 'Building takeoff',
    summary: 'Counts common rafters or trusses and roof sheathing for a simple gable roof.',
    keywords: ['roof', 'rafter', 'truss', 'sheathing', 'gable', 'pitch'],
    fields: [
      numField('lengthFt', 'Building length (along the ridge)', 'ft', 40, 4, 300, 0.5),
      numField('widthFt', 'Building width', 'ft', 28, 4, 100, 0.5),
      numField('pitch', 'Pitch, rise per 12', 'in', 6, 0, 24, 0.5),
      numField('overhangFt', 'Eave overhang', 'ft', 1.5, 0, 4, 0.25),
      spacingField('24'),
      boolField('trusses', 'Use trusses instead of rafters', false),
      numField('waste', 'Sheathing waste', '%', 10, 0, 30, 1),
    ],
  },
  (p, warnings) => {
    const L = p.n('lengthFt'), slope = Math.sqrt(1 + (p.n('pitch') / 12) ** 2);
    const rafterFt = (p.n('widthFt') / 2 + p.n('overhangFt')) * slope;
    const lines = ceil((L * 12) / Number(p.s('spacing'))) + 1;
    const area = 2 * rafterFt * L;
    const sheets = ceil((area * (1 + p.n('waste') / 100)) / 32);
    const trusses = p.b('trusses');
    warnings.push('Simple gable only. Hips, valleys, dormers and gable overhangs are extra. Trusses, rafter sizes, ridge and bracing need a design for your snow load.');
    return {
      summary: [
        { label: trusses ? 'Trusses' : 'Rafters', value: trusses ? String(lines) : `${lines * 2} at ${fmt(rafterFt, 2)} ft`, emphasis: true },
        { label: 'Sheathing', value: `${sheets} sheets (4 x 8)` },
        { label: 'Roof area', value: `${fmt(area, 0)} sq ft` },
      ],
      values: values({ rafters: trusses ? 0 : lines * 2, trusses: trusses ? lines : 0, rafter_length_ft: round(rafterFt, 2), roof_area_sqft: round(area, 1), sheathing_sheets: sheets }),
      takeoff: compact([
        trusses
          ? free(`Roof truss, ${fmt(p.n('widthFt'))} ft span`, lines, 'ea', { labourClass: 'carpenter' })
          : free(`Common rafter, ${fmt(rafterFt, 1)} ft before plumb cuts`, lines * 2, 'ea', { labourClass: 'carpenter' }),
        core('OSB-7/16', sheets, { note: 'roof sheathing' }),
      ]),
      references: ['Slope length = (half the width + overhang) x square root of (1 + (pitch / 12) squared)'],
    };
  }
);

// ---------- Concrete and masonry ----------
export const radiantLoop = make(
  {
    id: 'radiant-loop', name: 'Radiant floor PEX loop layout', trade: 'plumbing', category: 'Plumbing takeoff',
    summary: 'Works out oxygen-barrier PEX length, loop count and manifold ports for a radiant slab.',
    keywords: ['radiant', 'in-floor heat', 'hydronic', 'pex', 'manifold', 'loop'],
    fields: [
      numField('areaSqFt', 'Heated floor area', 'sq ft', 900, 10, 50000, 10),
      numField('spacingIn', 'Tube spacing', 'in', 12, 4, 24, 1),
      numField('maxLoopFt', 'Maximum loop length', 'ft', 300, 100, 600, 10, 'From the tubing manufacturer, for your tube size.'),
      numField('allowance', 'Allowance for bends and leaders', '%', 10, 0, 40, 1),
    ],
  },
  (p, warnings) => {
    const total = ceil(((p.n('areaSqFt') * 12) / p.n('spacingIn')) * (1 + p.n('allowance') / 100));
    const loops = ceil(total / p.n('maxLoopFt'));
    warnings.push('Layout length only. Heat output, flow, pump and water temperature need a hydronic design.');
    return {
      summary: [{ label: 'Tube length', value: `${fmt(total, 0)} ft`, emphasis: true }, { label: 'Loops / manifold ports', value: String(loops) }, { label: 'Average loop', value: `${fmt(total / loops, 0)} ft` }],
      values: values({ tube_ft: total, loops, average_loop_ft: round(total / loops, 1) }),
      takeoff: compact([free('Oxygen-barrier PEX tube', total, 'ft', { labourClass: 'plumber' }), free('Radiant manifold port', loops, 'ea', { labourClass: 'plumber' })]),
      references: ['Length = area x 12 / spacing, plus the allowance'],
    };
  }
);

export const heatPumpBackup = make(
  {
    id: 'heat-pump-backup', name: 'Heat pump backup heat', trade: 'hvac', category: 'Mechanical design',
    summary: 'Works out the backup heat needed when a heat pump loses capacity at the design temperature.',
    keywords: ['heat pump', 'backup', 'auxiliary heat', 'cold climate', 'strip heat'],
    fields: [
      numField('heatLoss', 'Design heat loss', 'BTU/h', 48000, 1000, 1000000, 500),
      numField('tons', 'Heat pump nominal size', 'ton', 3, 0.5, 50, 0.5),
      numField('capacity', 'Capacity kept at design temperature', '%', 62, 0, 120, 1, "Read it from the manufacturer's table at your design temperature. Use 0 below the cut-out temperature."),
    ],
  },
  (p, warnings) => {
    const output = p.n('tons') * 12000 * (p.n('capacity') / 100);
    const deficit = Math.max(0, p.n('heatLoss') - output);
    const kw = deficit / 3412.14;
    warnings.push("The capacity percentage is an assumption until you enter the manufacturer's figure for your design temperature.");
    return {
      summary: [{ label: 'Backup heat', value: `${fmt(kw, 1)} kW`, emphasis: true }, { label: 'Heat pump output at design', value: `${fmt(output, 0)} BTU/h` }, { label: 'Shortfall', value: `${fmt(deficit, 0)} BTU/h` }],
      values: values({ output_btuh: round(output, 0), deficit_btuh: round(deficit, 0), backup_kw: round(kw, 2) }),
      takeoff: compact([free(`Electric backup heater, ${fmt(kw, 1)} kW or larger`, kw > 0 ? 1 : 0, 'ea', { labourClass: 'hvac_mechanic' })]),
      references: ['Backup = design heat loss less heat pump output; 3,412.14 BTU/h per kW'],
    };
  }
);

export const furnaceSizing = make(
  {
    id: 'furnace-sizing', name: 'Furnace input sizing', trade: 'hvac', category: 'Mechanical design',
    summary: 'Converts a design heat loss to the furnace input rating needed at a given efficiency.',
    keywords: ['furnace', 'afue', 'gas', 'input', 'heating'],
    fields: [
      numField('heatLoss', 'Design heat loss', 'BTU/h', 62000, 1000, 500000, 500),
      numField('afue', 'Efficiency (AFUE)', '%', 96, 78, 99, 0.5),
      numField('ventFt', 'Vent run, one way', 'ft', 30, 0, 200, 1),
    ],
  },
  (p, warnings) => {
    const input = p.n('heatLoss') / (p.n('afue') / 100);
    const size = [60, 80, 100].find((k) => k * 1000 >= input);
    if (!size) warnings.push('The load is above the largest catalog furnace (100,000 BTU/h input). Split the system or price commercial equipment.');
    warnings.push('Size from a CSA F280 heat loss. Vent size and maximum length come from the furnace manufacturer.');
    const vent = p.n('ventFt') * 2;
    return {
      summary: [{ label: 'Required input', value: `${fmt(input, 0)} BTU/h`, emphasis: true }, { label: 'Catalog furnace', value: size ? `${size},000 BTU/h input` : 'None large enough' }, { label: 'Vent and intake pipe', value: `${fmt(vent, 0)} ft` }],
      values: values({ input_btuh: round(input, 0), furnace_input_btuh: size ? size * 1000 : null, vent_pipe_ft: vent }),
      takeoff: compact([size ? core(`FURNACE-${size}K`, 1) : free(`Furnace, ${fmt(input, 0)} BTU/h input or larger`, 1, 'ea', { labourClass: 'hvac_mechanic' }), free('Furnace vent and intake pipe', vent, 'ft', { labourClass: 'hvac_mechanic' })]),
      references: ['Input = heat loss / AFUE'],
    };
  }
);

