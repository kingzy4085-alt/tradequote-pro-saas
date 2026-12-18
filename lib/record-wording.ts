// Common wording for the long text boxes on safety records: LOTO permits, tailgate meetings and safety
// inspections. Picking a line adds it to the box; "__" marks a blank the crew fills in for this job.
// These are starting points, not a procedure: the company's written lockout procedure, the equipment
// maker's instructions and the province's OHS rules decide what a record must say.

export interface WordingGroup {
  label: string;
  lines: readonly string[];
}

export const RECORD_WORDING: Record<string, Record<string, readonly WordingGroup[]>> = {
  'loto-permits': {
    isolation_points: [
      {
        label: 'Before isolating',
        lines: [
          'All energy sources identified from the procedure / drawing __.',
          'Affected workers notified of the shutdown: __.',
          'Equipment stopped with its normal controls before the isolating devices were operated.',
        ],
      },
      {
        label: 'Electrical',
        lines: [
          'Breaker __ in panel __ switched OFF, locked and tagged.',
          'Fused disconnect __ opened, fuses pulled, locked and tagged.',
          'MCC bucket __ disconnect handle switched OFF, locked and tagged (drawout units racked out to disconnected).',
          'Main disconnect __ opened, locked and tagged.',
          'Control power for __ isolated at __, locked and tagged (in addition to the main power isolation, not instead of it).',
          'Other sources that can backfeed (UPS, generator, solar PV, batteries, second feed, control power from another panel) identified and isolated at __, locked and tagged; or none present: __.',
        ],
      },
      {
        label: 'Mechanical and fluid',
        lines: [
          'Valve __ closed, locked and tagged; downstream bleed valve __ open.',
          'Double block and bleed at __: valves __ and __ closed and locked, bleed __ open.',
          'Air supply valve __ closed and locked; line bled to zero at __.',
          'Hydraulic pump __ off and locked; accumulator bled to zero at __.',
          'Moving parts blocked or pinned at __ against gravity or spring energy.',
          'Process line __ drained, purged and blanked at __.',
        ],
      },
      {
        label: 'Group lockout',
        lines: [
          'Keys for all isolation locks placed in group lockout box __; each worker applied a personal lock to the box.',
          'Isolation list checked against drawing / procedure __ by __.',
        ],
      },
    ],
    verification_method: [
      {
        label: 'Electrical',
        lines: [
          'Voltage tester __ (rated for the circuit) proved on a known live source or proving unit, then used to test each phase phase-to-phase and phase-to-ground (and phase-to-neutral where present) at __; zero volts on all; tester proved again after the test. Arc-rated PPE worn until absence of voltage was confirmed.',
          'Tested at the point of work, on the load side of the isolating device.',
          "Stored energy discharged (capacitors, VFD bus) after the maker's discharge time and confirmed zero at __.",
          'Temporary protective grounds applied at __ after absence of voltage was confirmed (where the procedure requires them).',
        ],
      },
      {
        label: 'Try and gauges',
        lines: [
          'With everyone clear, try-start attempted at the local start control; equipment did not start; controls returned to OFF. (A try-start does not prove electrical parts are dead; test for absence of voltage as well.)',
          'Pressure gauge __ reads zero after bleeding.',
          'Moving parts confirmed at rest and blocked.',
          'Temperature at __ checked and safe to work: __.',
        ],
      },
      {
        label: 'Breaks and shift changes',
        lines: [
          'Zero energy verified again after the work was left unattended / after a break: __.',
          'Shift change: __ applied their own lock before __ removed theirs; zero energy verified again by __.',
        ],
      },
    ],
    release_notes: [
      {
        label: 'Before removing locks',
        lines: [
          'Work complete; tools, materials and temporary grounds removed.',
          'Guards and covers reinstalled at __.',
          'All workers accounted for and clear of the equipment; each removed their own lock.',
          'Affected workers notified before re-energizing: __.',
        ],
      },
      {
        label: 'Returning to service',
        lines: [
          'Each lock and tag removed by the person who applied it; isolation points restored in the order the procedure gives at __.',
          'Equipment returned to service and checked running normally by __.',
        ],
      },
    ],
  },
  'tailgate-logs': {
    hazards: [
      {
        label: 'Common hazards',
        lines: [
          'Work near energized equipment at __.',
          'Working at heights: ladders, scaffold or lift at __.',
          'Overhead lifting or hoisting at __.',
          'Other trades working in the same area: __.',
          'Housekeeping and trip hazards: cords, materials, openings.',
          'Hot work (cutting, brazing, grinding) at __.',
          'Silica dust from drilling, cutting or coring concrete.',
          'Confined space at __.',
          'Cold or heat stress; weather: __.',
          'Mobile equipment and traffic on site.',
        ],
      },
    ],
    controls: [
      {
        label: 'Common controls',
        lines: [
          'Lockout applied under permit __ before work starts.',
          'Fall protection: guardrails at __; where guardrails are not practical, harness tied off to an anchor rated for fall arrest at __; rescue plan: __.',
          'Energized equipment: approach and arc-flash boundaries marked at __; arc-rated PPE per the equipment label or risk assessment; energized work permit __ where the procedure requires one.',
          'Confined space entry permit __; atmosphere tested by __; attendant __; rescue plan reviewed.',
          'Spotter and barricades for lifts and overhead work.',
          'Hot work permit __; fire watch for __ minutes after work ends.',
          'Wet cutting or HEPA vacuum with dust shroud; respirators where required.',
          'Required PPE checked before work; see the PPE list.',
          'Emergency plan reviewed: muster point __, first aider __, nearest hospital __.',
          'Stop-work: anyone can stop a job they think is unsafe.',
        ],
      },
    ],
  },
  'safety-inspections': {
    findings: [
      {
        label: 'Common findings',
        lines: [
          'Site in good order; no hazards found in the areas checked.',
          'Extension cord at __ damaged; removed from service.',
          'GFCI at __ did not trip on test.',
          'Ladder at __ damaged or not tagged.',
          'Guardrail or floor opening cover missing at __.',
          'Fire extinguisher at __ out of date or missing.',
          'First aid kit at __ incomplete.',
          'Electrical panel at __ blocked or cover missing.',
          'Housekeeping: material or debris blocking access at __.',
        ],
      },
    ],
    corrective_actions: [
      {
        label: 'Common actions',
        lines: [
          'Fixed on the spot by __.',
          'Removed from service and tagged "Do not use"; replacement due __.',
          'Area barricaded until fixed; assigned to __, due __.',
          'Raised with the general contractor / owner: __.',
          'Toolbox talk on this topic scheduled for __.',
        ],
      },
    ],
  },
};

/** The wording groups for one text box, or none. */
export function wordingFor(slug: string, fieldKey: string): readonly WordingGroup[] {
  return RECORD_WORDING[slug]?.[fieldKey] ?? [];
}

/** Shown under the picker: the wording is a starting point, never the procedure. */
export const WORDING_NOTE =
  "Starting points only. Your company's written lockout procedure, the equipment maker's instructions and your province's OHS rules decide what this record must say.";

/** Labels of fields that still hold a "__" blank. A record should not be signed with one left in. */
export function blanksLeft(fields: Record<string, unknown>, labels: Record<string, string>): string[] {
  return Object.keys(labels).filter((k) => typeof fields[k] === 'string' && (fields[k] as string).includes('__')).map((k) => labels[k]);
}

/** Adds a line to what is already written, on its own line, without repeating it. */
export function addWording(current: string, line: string): string {
  const text = current.replace(/\s+$/, '');
  if (!line.trim()) return current;
  if (text.split('\n').some((l) => l.trim() === line.trim())) return current;
  return text ? `${text}\n${line}` : line;
}
