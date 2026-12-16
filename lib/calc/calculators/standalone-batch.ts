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

export const stairStringer = make(
  {
    id: 'stair-stringer', name: 'Stair stringer layout', trade: 'carpentry', category: 'Building takeoff',
    summary: 'Works out risers, treads, total run, stringer length and stringer count for a straight stair.',
    keywords: ['stairs', 'stringer', 'rise', 'run', 'treads', 'risers'],
    fields: [
      numField('totalRiseIn', 'Total rise, floor to floor', 'in', 108, 8, 240, 0.25),
      numField('targetRiserIn', 'Target riser height', 'in', 7.5, 5, 8, 0.125),
      numField('treadRunIn', 'Tread run', 'in', 10.25, 8, 14, 0.125),
      numField('widthIn', 'Stair width', 'in', 36, 24, 96, 1),
      numField('stringerSpacingIn', 'Maximum stringer spacing', 'in', 16, 12, 36, 1),
    ],
  },
  (p, warnings) => {
    const rise = p.n('totalRiseIn');
    const risers = Math.max(1, Math.round(rise / p.n('targetRiserIn')));
    const riser = rise / risers;
    const treads = Math.max(1, risers - 1);
    const run = treads * p.n('treadRunIn');
    const stringers = Math.max(2, ceil(p.n('widthIn') / p.n('stringerSpacingIn')) + 1);
    const lengthFt = Math.hypot(rise, run) / 12;
    if (riser > 200 / 25.4) warnings.push('The riser works out above 200 mm (7-7/8 in), higher than usually accepted for a private stair. Lower the target riser.');
    warnings.push('Confirm riser, run, width, headroom, landings and guards against your adopted building code.');
    return {
      summary: [
        { label: 'Risers', value: `${risers} at ${fmt(riser, 2)} in`, emphasis: true },
        { label: 'Treads', value: `${treads} at ${fmt(p.n('treadRunIn'), 3)} in run` },
        { label: 'Total run', value: `${fmt(run / 12, 2)} ft` },
        { label: 'Stringers', value: `${stringers} at ${fmt(lengthFt, 1)} ft minimum` },
      ],
      values: values({ risers, riser_in: round(riser, 3), treads, total_run_in: round(run, 2), stringers, stringer_length_ft: round(lengthFt, 2) }),
      takeoff: compact([
        free(`Stair stringer, 2x12, ${ceil(lengthFt)} ft`, stringers, 'ea', { labourClass: 'carpenter' }),
        free(`Stair tread, ${fmt(p.n('widthIn'), 0)} in`, treads, 'ea', { labourClass: 'carpenter' }),
      ]),
      references: ['Rise and run geometry; check limits in the building code your province adopts'],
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
export const retainingWall = make(
  {
    id: 'retaining-wall', name: 'Segmental retaining wall takeoff', trade: 'concrete', category: 'Building takeoff',
    summary: 'Counts courses, blocks and base gravel for a straight segmental block retaining wall.',
    keywords: ['retaining wall', 'block', 'landscape', 'courses', 'gravel'],
    fields: [
      numField('lengthFt', 'Wall length', 'ft', 40, 2, 500, 0.5),
      numField('heightFt', 'Wall height, including the buried course', 'ft', 3.5, 0.5, 12, 0.25),
      numField('blockHeightIn', 'Block height', 'in', 6, 3, 16, 0.5),
      numField('blockLengthIn', 'Block face length', 'in', 12, 6, 36, 0.5),
      numField('baseWidthFt', 'Gravel base width', 'ft', 2, 1, 6, 0.25),
      numField('baseDepthIn', 'Gravel base depth', 'in', 6, 4, 18, 1),
      numField('waste', 'Waste', '%', 5, 0, 25, 1),
    ],
  },
  (p, warnings) => {
    const w = 1 + p.n('waste') / 100;
    const courses = ceil((p.n('heightFt') * 12) / p.n('blockHeightIn'));
    const blocks = ceil(courses * ceil((p.n('lengthFt') * 12) / p.n('blockLengthIn')) * w);
    const gravel = p.n('lengthFt') * p.n('baseWidthFt') * (p.n('baseDepthIn') / 12) * 0.0283168 * w;
    if (p.n('heightFt') * 0.3048 > 1.2) warnings.push('Walls above about 1.2 m (4 ft), or carrying a slope or a load, usually need an engineer and a permit.');
    warnings.push('Drainage pipe, backfill, geogrid and caps are not included.');
    return {
      summary: [
        { label: 'Blocks', value: String(blocks), emphasis: true },
        { label: 'Courses', value: String(courses) },
        { label: 'Base gravel', value: `${fmt(gravel, 2)} m³` },
      ],
      values: values({ courses, blocks, base_gravel_m3: round(gravel, 2) }),
      takeoff: compact([free('Segmental retaining wall block', blocks, 'ea', { labourClass: 'labourer' }), core('GRAVEL-BASE', gravel, { note: 'wall base' })]),
      references: ["Geometry only; follow the block manufacturer's wall design"],
    };
  }
);

// ---------- Electrical ----------
export const loadAmperage = make(
  {
    id: 'load-amperage', name: 'Load amperage', trade: 'electrical', category: 'Electrical design',
    summary: 'Converts a load in kW to line current for single-phase or three-phase supplies.',
    keywords: ['amps', 'kw', 'current', 'power factor', 'three phase'],
    fields: [
      numField('kw', 'Load', 'kW', 10, 0.01, 5000, 0.1),
      selField('volts', 'Voltage', '240', [['120', '120 V'], ['208', '208 V'], ['240', '240 V'], ['347', '347 V'], ['480', '480 V'], ['600', '600 V']]),
      selField('phase', 'Phase', '1', [['1', 'Single-phase'], ['3', 'Three-phase']]),
      numField('pf', 'Power factor', undefined, 1, 0.1, 1, 0.01),
    ],
  },
  (p, warnings) => {
    const kva = p.n('kw') / p.n('pf');
    const amps = (kva * 1000) / (Number(p.s('volts')) * (p.s('phase') === '3' ? Math.sqrt(3) : 1));
    warnings.push('This is the calculated load current. Conductor and breaker sizes need the continuous-load and derating rules in your code book.');
    return {
      summary: [{ label: 'Line current', value: `${fmt(amps, 2)} A`, emphasis: true }, { label: 'Apparent power', value: `${fmt(kva, 2)} kVA` }],
      values: values({ amps: round(amps, 2), kva: round(kva, 2) }),
      takeoff: [],
      references: ['I = P / (V x pf), divided by the square root of 3 for three-phase', AHJ_CHECK_LINE],
    };
  }
);

// ---------- Plumbing ----------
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

export const greaseInterceptor = make(
  {
    id: 'grease-interceptor', name: 'Grease interceptor flow rate', trade: 'plumbing', category: 'Plumbing design',
    summary: 'Works out the flow a grease interceptor must handle from the sink size, fill level and drain time.',
    keywords: ['grease', 'interceptor', 'grease trap', 'commercial kitchen', 'restaurant', 'sink'],
    fields: [
      numField('compartments', 'Sink compartments', 'ea', 3, 1, 10, 1),
      numField('lengthIn', 'Compartment length', 'in', 24, 6, 72, 1),
      numField('widthIn', 'Compartment width', 'in', 20, 6, 72, 1),
      numField('depthIn', 'Compartment depth', 'in', 14, 4, 48, 1),
      numField('fill', 'Fill level', '%', 75, 25, 100, 5),
      numField('drainMin', 'Drain time', 'min', 2, 1, 5, 0.5),
    ],
  },
  (p, warnings) => {
    const gal = ((Math.ceil(p.n('compartments')) * p.n('lengthIn') * p.n('widthIn') * p.n('depthIn')) / 231) * (p.n('fill') / 100);
    const gpm = ceil(gal / p.n('drainMin'));
    warnings.push('Choose a certified interceptor rated at or above this flow, and confirm the sizing method with your municipality.');
    return {
      summary: [{ label: 'Required flow', value: `${gpm} US gpm`, emphasis: true }, { label: 'Sink volume drained', value: `${fmt(gal)} US gal` }],
      values: values({ flow_gpm: gpm, volume_us_gal: round(gal, 1) }),
      takeoff: compact([free(`Grease interceptor, ${gpm} US gpm or larger`, 1, 'ea', { labourClass: 'plumber' })]),
      references: ['Flow = sink volume x fill level / drain time; 231 cu in per US gallon'],
    };
  }
);

// ---------- HVAC ----------
export const coolingLoad = make(
  {
    id: 'cooling-load', name: 'Cooling load quick check', trade: 'hvac', category: 'Mechanical design',
    summary: 'Gives a rough cooling load and nominal tonnage from floor area, windows and occupants.',
    keywords: ['cooling', 'heat gain', 'tonnage', 'air conditioning', 'btu'],
    fields: [
      numField('areaSqFt', 'Conditioned floor area', 'sq ft', 2000, 50, 20000, 10),
      numField('windowSqFt', 'Window area', 'sq ft', 260, 0, 5000, 5),
      numField('occupants', 'Occupants', 'people', 4, 0, 200, 1),
      numField('floorFactor', 'Gain per sq ft of floor', 'BTU/h', 12, 4, 40, 1, 'Rule of thumb. Lower it for a tight, well insulated house.'),
      numField('windowFactor', 'Gain per sq ft of window', 'BTU/h', 35, 10, 120, 1, 'Rule of thumb. Raise it for west-facing or unshaded glass.'),
      numField('latent', 'Latent allowance', '%', 22, 0, 50, 1),
    ],
  },
  (p, warnings) => {
    const sensible = p.n('areaSqFt') * p.n('floorFactor') + p.n('windowSqFt') * p.n('windowFactor') + p.n('occupants') * 250;
    const total = sensible * (1 + p.n('latent') / 100);
    const tons = total / 12000;
    warnings.push('Quick check for budgeting only. Select equipment from a CSA F280 heat gain calculation.');
    return {
      summary: [{ label: 'Cooling load', value: `${fmt(total, 0)} BTU/h`, emphasis: true }, { label: 'Calculated', value: `${fmt(tons, 2)} tons` }, { label: 'Next half ton', value: `${fmt(ceil(tons * 2) / 2)} tons` }],
      values: values({ sensible_btuh: round(sensible, 0), total_btuh: round(total, 0), tons: round(tons, 2), nominal_tons: ceil(tons * 2) / 2 }),
      takeoff: [],
      references: ['Rule-of-thumb gains you can edit; 12,000 BTU/h per ton', 'CSA F280 for equipment selection'],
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

export const baseboardRadiation = make(
  {
    id: 'baseboard-radiation', name: 'Hydronic baseboard length', trade: 'hvac', category: 'Mechanical design',
    summary: 'Works out hydronic baseboard length and circulator flow for a design heat loss.',
    keywords: ['boiler', 'baseboard', 'hydronic', 'radiation', 'gpm', 'circulator'],
    fields: [
      numField('heatLoss', 'Design heat loss', 'BTU/h', 45000, 500, 1000000, 500),
      numField('output', 'Baseboard output', 'BTU/h per ft', 550, 100, 1500, 10, 'From the manufacturer, at your water temperature.'),
      numField('deltaT', 'Water temperature drop', '°F', 20, 5, 60, 1),
      numField('sectionFt', 'Section length', 'ft', 8, 2, 10, 1),
    ],
  },
  (p, warnings) => {
    const feet = ceil(p.n('heatLoss') / p.n('output'));
    const sections = ceil(feet / p.n('sectionFt'));
    const gpm = p.n('heatLoss') / (500 * p.n('deltaT'));
    warnings.push('Split the length room by room from the room heat losses. The flow formula assumes plain water, not glycol.');
    return {
      summary: [{ label: 'Baseboard', value: `${feet} ft`, emphasis: true }, { label: 'Sections', value: `${sections} at ${fmt(p.n('sectionFt'))} ft` }, { label: 'Circulator flow', value: `${fmt(gpm, 2)} US gpm` }],
      values: values({ baseboard_ft: feet, sections, flow_gpm: round(gpm, 2) }),
      takeoff: compact([free(`Hydronic baseboard section, ${fmt(p.n('sectionFt'))} ft`, sections, 'ea', { labourClass: 'plumber' })]),
      references: ['Flow = BTU/h / (500 x temperature drop)'],
    };
  }
);

export const ductVelocity = make(
  {
    id: 'duct-velocity', name: 'Duct air velocity', trade: 'hvac', category: 'Mechanical design',
    summary: 'Works out air velocity in a round or rectangular duct from the airflow and size.',
    keywords: ['duct', 'velocity', 'fpm', 'cfm', 'airflow', 'noise'],
    fields: [
      numField('cfm', 'Airflow', 'CFM', 400, 1, 50000, 5),
      selField('shape', 'Duct shape', 'round', [['round', 'Round'], ['rect', 'Rectangular']]),
      numField('widthIn', 'Diameter, or width', 'in', 10, 2, 120, 0.5),
      numField('heightIn', 'Height (rectangular only)', 'in', 8, 2, 120, 0.5),
    ],
  },
  (p, warnings) => {
    const W = p.n('widthIn');
    const area = p.s('shape') === 'rect' ? (W * p.n('heightIn')) / 144 : (Math.PI * (W / 2) ** 2) / 144;
    const fpm = p.n('cfm') / area;
    if (fpm > 900) warnings.push('Above about 900 ft/min, residential ducts tend to be noisy. Consider a larger duct.');
    return {
      summary: [{ label: 'Air velocity', value: `${fmt(fpm, 0)} ft/min`, emphasis: true }, { label: 'Duct area', value: `${fmt(area, 3)} sq ft` }],
      values: values({ velocity_fpm: round(fpm, 1), area_sqft: round(area, 4) }),
      takeoff: [],
      references: ['Velocity = airflow / duct area'],
    };
  }
);
