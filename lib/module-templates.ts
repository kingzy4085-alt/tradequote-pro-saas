/**
 * Common starting entries for the generic module forms: pick one and the title, notes and
 * dropdowns fill in, ready to edit. Each `values` key must be a visible field of that module and
 * each select value one of its options (tests/module-templates.test.ts checks both).
 * `__` marks a blank to fill in.
 */
export interface ModuleTemplate {
  /** What the picker shows. Defaults to the title. */
  label?: string;
  title: string;
  notes?: string;
  values?: Record<string, string>;
}

const lines = (...l: string[]) => l.join('\n');

export const MODULE_TEMPLATES: Record<string, ModuleTemplate[]> = {
  'safety-logs': [
    {
      title: 'Near miss: dropped object from height',
      values: { incident_type: 'Near Miss', severity: 'High' },
      notes: lines('What fell: __', 'Height: __', 'Area below barricaded: yes / no', 'Tool lanyards in use: yes / no', 'What was done right away: __'),
    },
    {
      title: 'Near miss: conductor found energized',
      values: { incident_type: 'Near Miss', severity: 'Critical' },
      notes: lines('Equipment: __', 'How it was found live: __', 'Was it locked out and tested before work: __', 'Work stopped and supervisor told at: __', 'Isolation re-checked by: __'),
    },
    {
      title: 'First aid: cut or laceration',
      values: { incident_type: 'First Aid', severity: 'Low' },
      notes: lines('Worker: __', 'Task (e.g. stripping cable, cutting strut): __', 'Gloves worn: yes / no', 'First aid given by: __'),
    },
    {
      title: 'First aid: something in the eye',
      values: { incident_type: 'First Aid', severity: 'Low' },
      notes: lines('Worker: __', 'Task (e.g. drilling overhead, grinding): __', 'Eye protection worn: yes / no', 'Eye wash used: yes / no'),
    },
    {
      title: 'Medical aid: worker sent for treatment',
      values: { incident_type: 'Medical Aid', severity: 'High' },
      notes: lines(
        'Worker: __',
        'Injury and body part: __',
        'Where treated: __',
        'Supervisor told at: __',
        'Report it to the board by the date on the WCB & Compliance page.',
      ),
    },
    {
      title: 'Lost time: worker off work after injury',
      values: { incident_type: 'Lost Time', severity: 'Critical' },
      notes: lines(
        'Worker: __',
        'Injury and body part: __',
        'First day off work: __',
        'Supervisor told at: __',
        'Report it to the board by the date on the WCB & Compliance page, and keep the return-to-work plan on this record.',
      ),
    },
    {
      title: 'Hazard: trip hazard or poor housekeeping',
      values: { incident_type: 'Hazard', severity: 'Medium' },
      notes: lines('Location: __', 'What (cable across walkway, off-cuts, packaging): __', 'Cleaned up by: __'),
    },
    {
      title: 'Hazard: open edge, hole or missing guardrail',
      values: { incident_type: 'Hazard', severity: 'High' },
      notes: lines('Location: __', 'Covered or guarded at: __', 'General contractor told: yes / no'),
    },
    {
      title: 'Hazard: arc flash or shock label missing',
      values: { incident_type: 'Hazard', severity: 'Medium' },
      notes: lines('Equipment: __', 'Label missing / damaged / out of date: __', 'Owner or engineer told: yes / no'),
    },
    {
      title: 'Property damage: equipment or vehicle strike',
      values: { incident_type: 'Property Damage', severity: 'Medium' },
      notes: lines('What was hit: __', 'Equipment or vehicle and operator: __', 'Spotter in place: yes / no', 'Photos taken: yes / no'),
    },
  ],

  inspections: [
    { title: 'Rough-in inspection', notes: lines('Area / level: __', 'Ready: boxes, conduit and cable in, bonding done, before drywall', 'Permit on site: yes / no') },
    { title: 'Underground / cover inspection', notes: lines('Run: __', 'Depth, warning tape and bedding ready to see before backfill') },
    { title: 'Service inspection', notes: lines('Service size: __ A', 'Meter base, main and grounding electrode ready', 'Utility booked for connection: __') },
    { title: 'Temporary power inspection', notes: lines('Temp panel / generator: __', 'GFCI protection tested: yes / no') },
    { title: 'Final electrical inspection', notes: lines('Panel directories filled in, cover plates on, devices tested', 'Deficiencies from last visit closed: __') },
    { title: 'Fire alarm verification', notes: lines('Verified by: __ (certified technician)', 'Report number: __') },
    { title: 'Plumbing rough-in inspection', notes: lines('DWV pressure/head test ready', 'Water lines capped and tested', 'Permit on site: yes / no') },
    { title: 'HVAC / gas inspection', notes: lines('Gas pressure test ready', 'Venting and combustion air complete', 'Permit on site: yes / no') },
    { title: 'Framing / building inspection', notes: lines('Framing, bracing and firestopping ready before cover', 'Permit on site: yes / no') },
    { title: 'Owner / engineer walkthrough', notes: lines('Attendees: __', 'Deficiencies go on the punch list.') },
  ],

  'punch-list': [
    { title: 'Missing cover plate', values: { priority: 'Normal', assigned_trade: 'Electrical' }, notes: 'Room / location: __' },
    { title: 'Panel directory not filled in', values: { priority: 'High', assigned_trade: 'Electrical' }, notes: 'Panel: __' },
    { title: 'Device or circuit not labelled', values: { priority: 'Normal', assigned_trade: 'Electrical' }, notes: 'Device / circuit: __' },
    { title: 'GFCI not tripping on test', values: { priority: 'Critical / Inspection Blocker', assigned_trade: 'Electrical' }, notes: 'Location and circuit: __' },
    { title: 'Exit sign or emergency light not working', values: { priority: 'Critical / Inspection Blocker', assigned_trade: 'Electrical' }, notes: 'Location: __' },
    { title: 'Bonding jumper missing', values: { priority: 'Critical / Inspection Blocker', assigned_trade: 'Electrical' }, notes: 'Equipment: __' },
    { title: 'Firestopping missing at electrical penetration', values: { priority: 'Critical / Inspection Blocker', assigned_trade: 'Electrical' }, notes: 'Wall / floor and location: __' },
    { title: 'Conduit or cable not supported', values: { priority: 'High', assigned_trade: 'Electrical' }, notes: 'Run and location: __' },
    { title: 'Fixture lens missing or not aimed', values: { priority: 'Normal', assigned_trade: 'Electrical' }, notes: 'Fixture type and room: __' },
    { title: 'Leak / drip at fixture or joint', values: { priority: 'High', assigned_trade: 'Plumbing' }, notes: 'Fixture and location: __' },
    { title: 'Drain slow or not vented properly', values: { priority: 'High', assigned_trade: 'Plumbing' }, notes: 'Fixture and location: __' },
    { title: 'No heat / no cooling in zone', values: { priority: 'High', assigned_trade: 'HVAC' }, notes: 'Zone, thermostat and equipment: __' },
    { title: 'Duct joint leaking / not sealed', values: { priority: 'Normal', assigned_trade: 'HVAC' }, notes: 'Run and location: __' },
    { title: 'Drywall damage / paint touch-up', values: { priority: 'Normal', assigned_trade: 'General Carpenter' }, notes: 'Room and wall: __' },
    { title: 'Door not latching / hardware missing', values: { priority: 'Normal', assigned_trade: 'General Carpenter' }, notes: 'Door and location: __' },
  ],

  'daily-logs': [
    { title: 'Electrical rough-in', notes: lines('Work completed: conduit / cable / boxes in __', 'Crew and hours: __', 'Delays or issues: __', 'Safety: tailgate held, hazards and controls __') },
    { title: 'Panel / service work', notes: lines('Work completed: panel / service __ set, feeders landed and torqued', 'Energized or still locked out: __', 'Delays or issues: __', 'Safety: LOTO permit # __, zero energy verified by __') },
    { title: 'Plumbing rough-in', notes: lines('Work completed: DWV / water lines in __, capped and tested', 'Test pressure and result: __', 'Delays or issues: __', 'Safety: __') },
    { title: 'HVAC install / start-up', notes: lines('Work completed: equipment / duct / piping in __', 'Start-up checks done: __', 'Delays or issues: __', 'Safety: __') },
    { title: 'Carpentry / framing', notes: lines('Work completed: framing / backing / doors in __', 'Material on site for tomorrow: yes / no', 'Delays or issues: __', 'Safety: fall protection / scaffold checked __') },
    { title: 'Delay / standby day', notes: lines('Work completed: __', 'Held up by: __ from __ to __', 'Crew and equipment standing: __', 'Told (GC / owner) at: __ by __') },
    { title: 'Inspection day', notes: lines('Inspection: __ with __', 'Result: passed / failed, defects __', 'Work completed around it: __', 'Safety: __') },
  ],

  'tailgate-logs': [
    { title: 'FLHA: energized work / arc flash', values: { topic: 'Energized work, shock and arc flash boundaries' }, notes: lines('Hazards: __', 'Controls: LOTO, test before touch, PPE category __', 'Everyone signed in before work starts') },
    { title: 'FLHA: working at height', values: { topic: 'Fall protection and ladders / lifts' }, notes: lines('Hazards: __', 'Controls: harness inspected, tie-off points __, ladder footing __') },
    { title: 'FLHA: trenching / underground', values: { topic: 'Trenching, locates and underground services' }, notes: lines('Locates on site and marked: yes / no', 'Hazards: cave-in, buried services __', 'Controls: shoring / sloping __, spotter __') },
    { title: 'FLHA: lifting / rigging', values: { topic: 'Lifting and rigging' }, notes: lines('Load and weight: __', 'Hazards: overhead load, swing radius __', 'Controls: rigging inspected, tag lines, barricaded drop zone') },
    { title: 'Toolbox: housekeeping and trip hazards', values: { topic: 'Housekeeping, cords and trip hazards' }, notes: lines('Area walked: __', 'Cleaned up: __') },
    { title: 'Toolbox: heat / cold stress', values: { topic: 'Heat / cold stress and hydration' }, notes: lines('Conditions today: __', 'Water, shade / warm-up breaks: __', 'Buddy checks for symptoms') },
    { title: 'Toolbox: new worker orientation', values: { topic: 'Site orientation for new workers' }, notes: lines('New workers: __', 'Emergency muster point, first aid, washrooms shown', 'Supervisor and safety rep named') },
  ],

  'safety-inspections': [
    { title: 'Weekly site walk', values: { inspection_type: 'Site Walk' }, notes: lines('Area: __', 'Checked: housekeeping, cords, ladders, guardrails, PPE, fire extinguishers', 'Findings and corrective actions go on the record') },
    { title: 'Ladder / scaffold inspection', values: { inspection_type: 'Scaffold / Ladder' }, notes: lines('Unit / location: __', 'Tag current and signed: yes / no', 'Defects tagged out: __') },
    { title: 'Vehicle / equipment pre-use', values: { inspection_type: 'Vehicle' }, notes: lines('Unit: __', 'Lights, tires, fluids, horn, backup alarm checked', 'Defects: __') },
    { title: 'Power tool / cord inspection', values: { inspection_type: 'Equipment' }, notes: lines('Tools checked: __', 'Damaged cords or guards tagged out and sent to repair: __') },
    { title: 'Fire safety check', values: { inspection_type: 'Fire Safety' }, notes: lines('Extinguishers in date and accessible: yes / no', 'Exits clear and exit signs lit: yes / no', 'Hot work permits closed out: __') },
    { title: 'Fall protection equipment check', values: { inspection_type: 'Equipment' }, notes: lines('Harnesses and lanyards inspected: __', 'Removed from service: __') },
  ],

  'loto-permits': [
    { title: 'LOTO: panel / MCC feeder', values: { equipment_isolated: 'Panel / MCC __ feeder __' }, notes: lines('Isolation points: breaker __ locked and tagged', 'Stored energy: capacitors discharged, waited __ min', 'Zero energy verified: meter __, phase to phase and phase to ground, try-start') },
    { title: 'LOTO: motor / conveyor drive', values: { equipment_isolated: 'Motor / conveyor __' }, notes: lines('Isolation points: disconnect __ locked and tagged', 'Stored energy: rotation stopped, tension released __', 'Zero energy verified: meter __ and try-start at local and remote') },
    { title: 'LOTO: pump / piping', values: { equipment_isolated: 'Pump __' }, notes: lines('Isolation points: disconnect __, suction and discharge valves __ locked', 'Stored energy: drained and bled to zero pressure __', 'Zero energy verified: gauge at zero, try-start') },
    { title: 'LOTO: HVAC unit / fan', values: { equipment_isolated: 'AHU / fan __' }, notes: lines('Isolation points: disconnect __ locked and tagged', 'Stored energy: fan stopped, dampers secured __', 'Zero energy verified: meter __ and try-start') },
    { title: 'LOTO: generator / transfer switch', values: { equipment_isolated: 'Generator / ATS __' }, notes: lines('Isolation points: breaker __, auto-start disabled and locked __', 'Stored energy: battery / fuel isolated __', 'Zero energy verified: meter __, no auto start on utility loss') },
  ],

  'tool-crib': [
    { title: 'Insulation tester (megger)', notes: lines('Make / model / serial: __', 'Calibrated: __ Next due: __', 'Leads and case checked on return') },
    { title: 'Multimeter / clamp meter', notes: lines('Make / model / serial: __', 'CAT rating: __ Calibrated: __ Next due: __') },
    { title: 'Torque wrench', notes: lines('Range: __ Serial: __', 'Calibrated: __ Next due: __', 'Returned set to lowest setting: yes / no') },
    { title: 'Rotary hammer drill', notes: lines('Make / model / serial: __', 'Bits and case with it: __') },
    { title: 'Cable puller / tugger', notes: lines('Make / model / serial: __', 'Rope condition checked: __') },
    { title: 'Thermal camera', notes: lines('Make / model / serial: __', 'Calibrated: __ Next due: __') },
    { title: 'Fall protection kit', notes: lines('Harness size / serial: __ Lanyard serial: __', 'Inspected: __ Next inspection due: __') },
  ],

  commissioning: [
    {
      title: 'MCC functional test',
      values: { system_type: 'Motor control' },
      notes: lines('Bucket / starter: __', 'Overload set from the motor nameplate and the maker\'s table: __ A', 'Interlocks and permissives checked', 'Start / stop from local and remote', 'Rotation checked with the load uncoupled or with the owner present'),
    },
    {
      title: 'VFD start-up',
      values: { system_type: 'Motor control' },
      notes: lines('Drive: __', 'Motor nameplate entered (V, FLA, RPM, Hz)', 'Accel / decel and min / max speed: __', 'Run in hand and auto', 'Parameter backup saved'),
    },
    {
      title: 'Switchgear energization',
      values: { system_type: 'Power distribution' },
      notes: lines('Gear: __', 'Insulation resistance and torque records attached', 'Protective settings applied from the coordination study', 'Energization plan reviewed with the owner: yes / no'),
    },
    {
      title: 'Generator and transfer switch test',
      values: { system_type: 'Standby power' },
      notes: lines('Generator / ATS: __', 'Utility fail transfer time: __ s', 'Retransfer and cool-down checked', 'Load bank or building load: __'),
    },
    {
      title: 'Lighting controls functional test',
      values: { system_type: 'Lighting' },
      notes: lines('Area: __', 'Occupancy sensors, daylight dimming and schedules checked', 'Emergency override checked'),
    },
    {
      title: 'Emergency lighting test',
      values: { system_type: 'Life safety' },
      notes: lines('Area: __', 'Run time on battery: __ min (needed: __ min under the building code)', 'Units failed: __'),
    },
    {
      title: 'Fire alarm verification',
      values: { system_type: 'Fire alarm' },
      notes: lines('Verified by: __ (certified technician)', 'Devices tested: __ of __', 'Report number: __'),
    },
    { title: 'Domestic water pressure test', values: { system_type: 'Plumbing' }, notes: lines('System / zone: __', 'Test pressure and hold time from the spec or code: __', 'Pressure at start / end: __ / __', 'Leaks found and repaired: __') },
    { title: 'DWV test', values: { system_type: 'Plumbing' }, notes: lines('Stacks / zones tested: __', 'Head or air pressure and hold time: __', 'Result and inspector sign-off: __') },
    { title: 'HVAC air balance', values: { system_type: 'HVAC' }, notes: lines('System / zone: __', 'Design vs measured airflow: __', 'Balanced by: __ Report #: __') },
    { title: 'Boiler / heating plant start-up', values: { system_type: 'HVAC' }, notes: lines('Unit tag: __', 'Combustion readings: __', 'Safeties and low-water cut-off tested: yes / no', 'Started by: __') },
    { title: 'Door hardware and egress check', values: { system_type: 'General carpentry' }, notes: lines('Doors checked: __', 'Closers, latching and panic hardware work: yes / no', 'Fire doors labelled and self-closing: yes / no') },
  ],

  'cable-testing': [
    {
      title: 'Insulation resistance test, 600 V cable',
      values: { test_voltage: '1000 V DC' },
      notes: lines(
        'Phase to phase and phase to ground, 1 minute each',
        'Temperature: __ °C',
        'Equipment that cannot take the test voltage disconnected: yes / no',
        'Pass value from the project spec or the cable maker: __',
        'Megger model and calibration date: __',
      ),
    },
    {
      title: 'Insulation resistance test, medium voltage cable',
      notes: lines('Rated voltage: __ kV', 'Test voltage from the spec or testing standard: __', 'Temperature: __ °C', 'Other conductors and the shield grounded during the test', 'Pass value: __'),
    },
    { title: 'Continuity and phase rotation', notes: lines('From: __ To: __', 'Phase rotation at the load: __', 'Matches the drawing: yes / no') },
    { title: 'Ground resistance test', notes: lines('Electrode: __', 'Method (fall of potential / clamp-on): __', 'Reading: __ Ω', 'Target from the spec or engineer: __ Ω') },
    { title: 'Fibre loss test', notes: lines('Link: __', 'Wavelengths: __ nm', 'Loss: __ dB (budget: __ dB)', 'Meter and calibration date: __') },
  ],

  'quality-control': [
    { title: 'Termination torque check', notes: lines('Panel / equipment: __', 'Torque value from the maker: __', 'Torque wrench ID and calibration date: __', 'Torque stripe applied: yes / no') },
    { title: 'Bonding and grounding check', notes: lines('Equipment: __', 'Bonding jumpers and grounding conductors sized to the drawings', 'Connections tight and listed for the use') },
    { title: 'Panel labelling and directory check', notes: lines('Panel: __', 'Directory matches the circuits as built', 'Arc flash / shock label on: yes / no') },
    { title: 'Conduit and support check', notes: lines('Run: __', 'Supports, fittings and fill checked', 'Expansion fittings where needed') },
    { title: 'Cable tray check', notes: lines('Tray: __', 'Fill, separation of voltages and bonding checked') },
    { title: 'Device mounting heights check', notes: lines('Area: __', 'Heights match the drawings and accessibility requirements') },
    { title: 'Pipe slope and support check', notes: lines('Run: __', 'Slope to the drawing / code: __', 'Hangers, spacing and firestopping checked') },
    { title: 'Duct leakage / sealing check', notes: lines('Run: __', 'Joints sealed, insulation and vapour barrier intact', 'Leakage class / test required: __') },
    { title: 'Framing and firestopping check', notes: lines('Wall / floor: __', 'Stud spacing, blocking and rated assemblies as drawn', 'Penetrations firestopped before cover: yes / no') },
  ],

  'non-conformance': [
    { title: 'Wrong cable type or size installed', notes: lines('Drawing / spec: __', 'Installed: __', 'Specified: __', 'Engineer to decide the fix: yes / no') },
    { title: 'Damaged cable jacket', notes: lines('Cable and location: __', 'How it was damaged: __', 'Test results after repair: __') },
    { title: 'Material does not match the approved submittal', notes: lines('Item: __', 'Submittal #: __', 'Received: __') },
    { title: 'Installed off the drawing', notes: lines('Drawing: __', 'What was installed and where: __', 'Reason: __') },
    { title: 'Failed test', notes: lines('Test and equipment: __', 'Result: __', 'Retest date: __') },
  ],

  rfis: [
    { title: 'Confirm feeder size and breaker rating', notes: lines('Drawing / panel schedule: __', 'Question: __', 'Our suggested answer: __', 'Holds up work on: __') },
    { title: 'Drawings and spec disagree', notes: lines('Drawing: __', 'Spec section: __', 'Which one governs? __') },
    { title: 'Clash with another trade', notes: lines('Location: __', 'Trade and item: __', 'Our suggested route: __') },
    { title: 'Confirm fixture or device model', notes: lines('Type / tag: __', 'Question: __') },
    { title: 'Circuit missing from the panel schedule', notes: lines('Panel: __', 'Load: __', 'Suggested circuit: __') },
    { title: 'Request a substitution', notes: lines('Specified: __', 'Proposed: __', 'Reason (lead time, cost): __') },
    { title: 'Confirm pipe material and joining method', notes: lines('System: __', 'Spec section: __', 'Question: __') },
    { title: 'Confirm equipment location or clearance', notes: lines('Equipment tag: __', 'Drawing: __', 'Service clearance available: __') },
    { title: 'Wall / floor assembly or fire rating unclear', notes: lines('Location: __', 'Drawing detail: __', 'Question: __') },
  ],

  submittals: [
    { title: 'Lighting fixture schedule', values: { spec_section: '26 51 00' }, notes: 'Section number from your project spec.' },
    { title: 'Panelboards', values: { spec_section: '26 24 16' }, notes: 'Section number from your project spec.' },
    { title: 'Switchboards', values: { spec_section: '26 24 13' }, notes: 'Section number from your project spec.' },
    { title: 'Wiring devices', values: { spec_section: '26 27 26' }, notes: 'Section number from your project spec.' },
    { title: 'Conductors and cables', values: { spec_section: '26 05 19' }, notes: 'Section number from your project spec.' },
    { title: 'Grounding and bonding', values: { spec_section: '26 05 26' }, notes: 'Section number from your project spec.' },
    { title: 'Transfer switches', values: { spec_section: '26 36 23' }, notes: 'Section number from your project spec.' },
    { title: 'Plumbing fixtures', values: { spec_section: '22 40 00' }, notes: 'Section number from your project spec.' },
    { title: 'HVAC equipment', values: { spec_section: '23 00 00' }, notes: 'Section number from your project spec.' },
    { title: 'Doors and hardware', values: { spec_section: '08 10 00' }, notes: 'Section number from your project spec.' },
  ],

  drawings: [
    { title: 'Single line diagram', values: { drawing_number: 'E-101' }, notes: lines('Revision: __', 'Issued for construction date: __', 'Supersedes: __') },
    { title: 'Power and lighting plan', values: { drawing_number: 'E-201' }, notes: lines('Floor / area: __', 'Revision: __') },
    { title: 'Panel schedules', values: { drawing_number: 'E-601' }, notes: lines('Panels: __', 'As-built circuits confirmed: yes / no') },
    { title: 'Plumbing plan and riser diagram', values: { drawing_number: 'P-201' }, notes: lines('Floor / area: __', 'Revision: __', 'Fixture units / sizing basis: __') },
    { title: 'HVAC plan and duct layout', values: { drawing_number: 'M-201' }, notes: lines('Floor / area: __', 'Revision: __', 'Equipment tags match the schedule: yes / no') },
    { title: 'Architectural floor plan', values: { drawing_number: 'A-201' }, notes: lines('Floor / area: __', 'Revision: __', 'Wall types and fire ratings shown: yes / no') },
    { title: 'As-built drawings', notes: lines('Sheets marked up: __', 'Sent to: __ on __', 'Redlines include buried / concealed work: yes / no') },
  ],

  documents: [
    { title: 'Project specifications', values: { category: 'Specifications' }, notes: lines('Divisions that apply to us: __', 'Addenda received: __') },
    { title: 'Site safety plan', values: { category: 'Safety' }, notes: lines('Reviewed with the crew on: __', 'Emergency contacts and muster point in it: yes / no') },
    { title: 'Equipment operation and maintenance manual', values: { category: 'Manual' }, notes: lines('Equipment tag: __', 'Copy handed to the owner on: __') },
    { title: 'Testing and commissioning procedure', values: { category: 'Procedure' }, notes: lines('Systems covered: __', 'Acceptance values come from: __ (spec / maker)') },
    { title: 'Permit and inspection records', values: { category: 'Permits' }, notes: lines('Permit #: __', 'Inspections passed: __', 'Final / occupancy: __') },
    { title: 'Closeout package index', values: { category: 'Closeout' }, notes: lines('As-builts, O&M manuals, warranties, test reports, training records', 'Sent to: __ on __') },
  ],

  'site-vault': [
    { title: 'Executed contract and change orders', values: { document_type: 'Contract', confidentiality: 'Confidential' }, notes: lines('Contract date: __', 'Holdback and payment terms noted in the job file: yes / no') },
    { title: 'Plant access card / key list', values: { document_type: 'Access list', confidentiality: 'Restricted' }, notes: lines('Cards issued to: __', 'Returned on: __') },
    { title: 'Client confidential drawings', values: { document_type: 'Drawings', confidentiality: 'Restricted' }, notes: lines('Received from: __', 'Return or destroy at job end: __') },
    { title: 'Insurance certificates', values: { document_type: 'Insurance', confidentiality: 'Internal' }, notes: lines('Liability expiry: __', 'WCB clearance expiry: __') },
    { title: 'Bonding documents', values: { document_type: 'Bond', confidentiality: 'Confidential' }, notes: lines('Bond #: __', 'Expiry / release condition: __') },
    { title: 'Alarm, gate and lock codes', values: { document_type: 'Access codes', confidentiality: 'Restricted' }, notes: lines('Site: __', 'Codes changed at handover: yes / no') },
  ],

  'defect-liability': [
    { title: 'GFCI tripping', values: { severity: 'Major' }, notes: lines('Location and circuit: __', 'Loads on the circuit: __', 'Tested with loads unplugged: yes / no') },
    { title: 'Leak at fixture or joint', values: { severity: 'Major' }, notes: lines('Fixture and location: __', 'Water shut off / contained: yes / no', 'Damage to finishes: __') },
    { title: 'No heat or no cooling', values: { severity: 'Critical' }, notes: lines('Zone and equipment tag: __', 'Thermostat / controls checked: __', 'Temporary heat or cooling in place: yes / no') },
    { title: 'Door not latching / hardware failing', values: { severity: 'Minor' }, notes: lines('Door and location: __', 'Fire door: yes / no (if yes, treat as urgent)') },
    { title: 'Cracked tile, grout or drywall', values: { severity: 'Minor' }, notes: lines('Room and wall: __', 'Movement or water behind it: __') },
    { title: 'Breaker tripping under load', values: { severity: 'Critical' }, notes: lines('Panel and circuit: __', 'Load measured: __ A', 'Left off / made safe: yes / no') },
  ],

  warranty: [
    { title: 'Switchgear / panelboard warranty', notes: lines('Equipment tag: __', 'Maker and serial #: __', 'Starts at energization or turnover: __', 'Claim contact: __') },
    { title: 'Generator warranty', notes: lines('Unit and serial #: __', 'Service visits the warranty requires: __', 'Claim contact: __') },
    { title: 'HVAC equipment warranty', notes: lines('Unit tag and serial #: __', 'Compressor / parts / labour terms differ: __', 'Registered with the maker: yes / no') },
    { title: 'Water heater / boiler warranty', notes: lines('Unit and serial #: __', 'Tank vs parts years: __', 'Anode / service requirements: __') },
    { title: 'Lighting fixture warranty', notes: lines('Fixture type and quantity: __', 'Driver included: yes / no', 'Claim contact: __') },
    { title: 'Roof / envelope workmanship warranty', notes: lines('Area covered: __', 'Starts at substantial completion: __', 'Exclusions: __') },
  ],

  rfq: [
    { title: 'Switchboard / panelboard pricing', notes: lines('Sent to: __', 'Drawings and spec section attached: yes / no', 'Freight and lead time asked for: yes / no', 'Quote due: __') },
    { title: 'Lighting package pricing', notes: lines('Fixture schedule attached: yes / no', 'Alternates allowed: yes / no', 'Quote due: __') },
    { title: 'Generator and transfer switch pricing', notes: lines('kW, voltage, fuel: __', 'Start-up and load bank included: yes / no', 'Quote due: __') },
    { title: 'Plumbing fixtures and trim pricing', notes: lines('Fixture schedule attached: yes / no', 'Rough-in valves included: yes / no', 'Quote due: __') },
    { title: 'HVAC equipment pricing', notes: lines('Units and tags: __', 'Controls included: yes / no', 'Start-up included: yes / no', 'Quote due: __') },
    { title: 'Lumber and framing material pricing', notes: lines('Takeoff attached: yes / no', 'Delivery to site included: yes / no', 'Price held until: __') },
  ],

  rfp: [
    { title: 'Municipal / public tender', notes: lines('Owner: __', 'Closing date and time: __', 'Bid bond / security required: __', 'Site visit mandatory: yes / no', 'Addenda to watch for: __') },
    { title: 'General contractor invitation to bid', notes: lines('GC: __', 'Drawings and spec received: yes / no', 'Our scope exclusions to state: __', 'Bid due to the GC: __') },
    { title: 'Design-build opportunity', notes: lines('Owner: __', 'Performance requirements: __', 'Design cost allowance: __', 'Closing: __') },
    { title: 'Service / maintenance contract', notes: lines('Facility: __', 'Term and renewal: __', 'Response time required: __', 'Closing: __') },
    { title: 'Shutdown / turnaround work', notes: lines('Plant: __', 'Shutdown window: __', 'Crew size and tickets required: __', 'Closing: __') },
  ],

  tasks: [
    { title: 'Order breakers for panel __' },
    { title: 'Book the inspection', notes: 'Inspection type and date wanted: __' },
    { title: 'Order long-lead gear', notes: lines('Item: __', 'Lead time: __ weeks', 'Needed on site by: __') },
    { title: 'Update panel schedules to as-built' },
    { title: 'Submit as-built drawings' },
    { title: 'Book a lift or crane', notes: lines('Type and size: __', 'Dates: __') },
  ],

  maintenance: [
    { title: 'Oil and filter change', notes: 'Odometer / hours: __' },
    { title: 'Annual vehicle safety inspection', notes: 'Inspection station and certificate #: __' },
    { title: 'Lift (MEWP) annual inspection', notes: lines('Unit: __', 'Inspected by: __', 'Next due: __') },
    { title: 'Generator service', notes: lines('Unit: __', 'Hours: __', 'Oil, filters, coolant and battery checked') },
    { title: 'Tire change or repair', notes: 'Unit: __' },
  ],

  hiring: [
    { title: 'Journeyperson electrician', values: { position: 'Journeyperson electrician' }, notes: lines('Ticket #: __ Province: __', 'Red Seal: yes / no', 'Safety tickets (WHMIS, fall protection, first aid, H2S, CSTS): __') },
    { title: 'Apprentice electrician', values: { position: 'Apprentice electrician' }, notes: lines('Year / level: __', 'Hours logged: __', 'Safety tickets: __') },
    { title: 'Industrial electrician', values: { position: 'Industrial electrician' }, notes: lines('Ticket #: __', 'Plant / shutdown experience: __', 'Safety tickets: __') },
    { title: 'Instrumentation technician', values: { position: 'Instrumentation technician' }, notes: lines('Ticket #: __', 'Safety tickets: __') },
    { title: 'Foreman', values: { position: 'Foreman' }, notes: lines('Crew size run before: __', 'Safety tickets: __') },
  ],
};

export function templatesFor(slug: string): ModuleTemplate[] {
  return MODULE_TEMPLATES[slug] ?? [];
}

/**
 * What the form looks like after choosing a template. Title and notes are replaced only when empty
 * or still what an earlier template put there, so nothing the user typed is lost; other notes get
 * the template's added below.
 */
export function applyTemplate<F extends Record<string, string | boolean>>(form: F, t: ModuleTemplate, previous?: ModuleTemplate): F {
  const title = String(form.title ?? '');
  const notes = String(form.notes ?? '');
  const keepTitle = title.trim() !== '' && title !== previous?.title;
  const ownNotes = notes.trim() !== '' && notes !== (previous?.notes ?? '');
  return {
    ...form,
    ...(t.values ?? {}),
    title: keepTitle ? title : t.title,
    notes: !t.notes ? (ownNotes ? notes : '') : ownNotes ? `${notes}\n${t.notes}` : t.notes,
  };
}
