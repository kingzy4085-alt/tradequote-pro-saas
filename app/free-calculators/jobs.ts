// The jobs with their own public quote calculator page. Each one opens the shared quote builder on a template.
// Only jobs the cost book can price are here. A deck is not: there are no pressure-treated lumber or hardware prices.
export interface JobPage {
  slug: string;
  templateId: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  /** What moves the price on this job, beyond the sliders. */
  priceFactors: string[];
  /** Costs the calculator does not include. */
  leftOut: string[];
  /** Calculators in /tools that size part of this job. */
  related: string[];
  /** Questions only this job raises. The price, hours and source answers are worked out on the page. */
  faqs: { q: string; a: string }[];
}

export const JOB_PAGES: readonly JobPage[] = [
  {
    slug: '200a-service-upgrade',
    templateId: 'service-200a',
    title: '200 A service upgrade cost calculator for Canada',
    description: 'Price a 200 A service upgrade by province: loadcentre, meter socket, 2/0 copper, grounding, labour hours and tax. Free for Canadian electrical contractors, no signup.',
    heading: '200 A service upgrade calculator',
    intro: 'Set the feeder run, province, labour rate and markup. You get the material list, labour hours and the total to your client in Canadian dollars.',
    priceFactors: [
      'Feeder length. 2/0 copper is sold by the metre, so every extra metre adds three conductors and conduit.',
      'Overhead or underground supply, and whether the mast or meter location has to move.',
      'How many existing circuits have to be moved over and relabelled.',
    ],
    leftOut: ['Permit and inspection fees', 'Utility disconnect and reconnect charges', 'Trenching, mast work and wall repair'],
    related: ['dwelling-load', 'conductor-size', 'voltage-drop'],
    faqs: [
      { q: 'Is 200 A enough for an EV charger and a heat pump?', a: 'It depends on the load calculation for that house, not on the panel size alone. Run the dwelling load calculator with the charger and the heat pump added before you quote.' },
    ],
  },
  {
    slug: 'ev-charger-installation',
    templateId: 'ev-charger',
    title: 'EV charger installation cost calculator for Canada',
    description: 'Price a Level 2 EV charger install: 48 A charger, 60 A breaker, 6/3 cable, conduit, labour and provincial tax. Free quote calculator for Canadian electricians, no signup.',
    heading: 'EV charger installation calculator',
    intro: 'Set the distance from the panel, then your province, labour rate and markup. The calculator prices a hardwired Level 2 charger on its own 60 A circuit.',
    priceFactors: [
      'Distance from the panel to the parking spot, and how much of it needs conduit.',
      'Whether the existing service has room for the charger. If not, the job also needs load management or a service upgrade.',
      'Who supplies the charger. Its line covers the charger and about 3 hours to mount and connect it, so a client-supplied unit takes off the material cost only.',
    ],
    leftOut: ['Permit and inspection fees', 'Trenching to a detached garage or driveway post', 'Load management equipment or a service upgrade'],
    related: ['ev-charger-circuit', 'dwelling-load', 'voltage-drop'],
    faqs: [
      { q: 'Why is a 48 A charger on a 60 A circuit?', a: 'EV charging is treated as a continuous load, so the circuit is sized above what the charger draws. This page prices a 48 A charger on a 60 A breaker. Check the charger’s instructions and your local code.' },
    ],
  },
  {
    slug: 'panel-change',
    templateId: 'panel-change',
    title: 'Electrical panel change cost calculator for Canada',
    description: 'Price an electrical panel change by circuit count: 200 A loadcentre, standard and AFCI breakers, labour hours and tax by province. Free for Canadian contractors, no signup.',
    heading: 'Electrical panel change calculator',
    intro: 'Set the number of circuits, then your province, labour rate and markup. The calculator prices the new loadcentre, the breakers and the time to move each circuit over.',
    priceFactors: [
      'Circuit count. Breakers and labour both grow with every circuit you move.',
      'How many circuits need AFCI breakers, which cost several times more than standard ones.',
      'Short or damaged conductors that have to be extended or spliced to reach the new panel.',
    ],
    leftOut: ['A new meter socket and service conductors. This assumes the house already has a 200 A service; if not, price a 200 A service upgrade', 'Permit and inspection fees', 'Utility disconnect and reconnect charges', 'Repairs to old wiring found once the panel is open'],
    related: ['dwelling-load', 'box-fill', 'conductor-size'],
    faqs: [
      { q: 'Is a panel change the same as a service upgrade?', a: 'No. A panel change replaces the loadcentre on the service you already have. A service upgrade also replaces the meter socket and the service conductors, so it costs more.' },
    ],
  },
  {
    slug: 'pot-light-retrofit',
    templateId: 'pot-light-retrofit',
    title: 'Pot light installation cost calculator for Canada',
    description: 'Price a pot light retrofit by number of lights: LED slim fixtures, 14/2 cable, dimmers, ceiling repair, labour and tax by province. Free for Canadian contractors, no signup.',
    heading: 'Pot light retrofit calculator',
    intro: 'Set the number of lights, then your province, labour rate and markup. The calculator prices LED slim pot lights cut into a finished ceiling, with a dimmer and patching materials.',
    priceFactors: [
      'Access from above. An open attic is much faster than fishing cable through a finished ceiling between floors.',
      'Joist direction, blocking and insulation in the way of the cable run.',
      'How many switching zones and dimmers the client wants.',
    ],
    leftOut: ['Permit and inspection fees', 'Repainting the whole ceiling', 'Removing old fixtures or repairing existing wiring'],
    related: ['lighting-layout', 'voltage-drop', 'residential-wiring-takeoff'],
    faqs: [
      { q: 'Why does the price per light drop on a bigger job?', a: 'The dimmer, the first cable run and the setup are paid for once. Slide the number of lights up and watch the total: it grows slower than the light count.' },
    ],
  },
  {
    slug: 'furnace-replacement',
    templateId: 'furnace-replacement',
    title: 'Furnace replacement cost calculator for Canada',
    description: 'Price a high-efficiency gas furnace replacement by size and province: furnace, thermostat, duct, labour hours and tax. Free for Canadian HVAC contractors, no signup.',
    heading: 'Furnace replacement calculator',
    intro: 'Pick the furnace size, then your province, labour rate and markup. The calculator prices the furnace, a thermostat and any new 6 in duct you need to run.',
    priceFactors: [
      'Furnace size. Run the heat loss first: an oversized furnace costs more and short cycles.',
      'New duct or extra registers to fix rooms that never heated well.',
      'Access. A tight mechanical room or a furnace behind finished walls takes longer.',
    ],
    leftOut: ['Venting, condensate drain and gas piping changes', 'Sheet metal transitions to the old plenum', 'Permit and inspection fees', 'Removing asbestos or old oil equipment'],
    related: ['furnace-sizing', 'heat-loss', 'round-duct-takeoff'],
    faqs: [
      { q: 'What size of furnace should I quote?', a: 'Size it from a heat loss, not from the old nameplate. Many older furnaces are bigger than the house needs. The furnace sizing calculator gives you a starting point.' },
    ],
  },
  {
    slug: 'heat-pump-installation',
    templateId: 'heat-pump',
    title: 'Heat pump installation cost calculator for Canada',
    description: 'Price a 2 ton or 3 ton cold-climate heat pump added to an existing furnace: equipment, line set, circuit, disconnect, labour and tax. Free for Canadian HVAC contractors.',
    heading: 'Heat pump installation calculator',
    intro: 'Pick the size and the length of the new circuit, then your province, labour rate and markup. The calculator prices the outdoor unit with its coil, a 25 ft line set, the thermostat, the breaker, the cable and the disconnect.',
    priceFactors: [
      'Heat pump size, which comes from the heat loss and the cooling load.',
      'Distance from the panel to the outdoor unit, and whether the line set has to be longer than 25 ft.',
      'Backup heat. This assumes the existing furnace stays and does that job.',
    ],
    leftOut: ['A new furnace or air handler', 'Electric backup heat', 'A service upgrade if the panel has no room', 'Permit and inspection fees', 'Wall brackets, snow stand and line covers'],
    related: ['heat-pump-backup', 'furnace-sizing', 'dwelling-load'],
    faqs: [
      { q: 'Is the circuit always 40 A?', a: 'No. This page prices a 40 A two-pole breaker with 8/3 cable as a typical case. Use the minimum circuit ampacity and maximum breaker size on the unit’s nameplate for the real job.' },
    ],
  },
  {
    slug: 'water-heater-replacement',
    templateId: 'water-heater',
    title: 'Water heater replacement cost calculator for Canada',
    description: 'Price a gas tank, electric tank or tankless water heater replacement by province: heater, shut-off valve, copper, labour hours and tax. Free for Canadian plumbers.',
    heading: 'Water heater replacement calculator',
    intro: 'Pick gas tank, electric tank or tankless, then your province, labour rate and markup. The calculator prices the heater, a new shut-off valve and the copper to connect it.',
    priceFactors: [
      'The type of heater. Tankless equipment costs more and takes longer to hang and connect.',
      'How much pipe has to be rerouted to reach the new connections.',
      'Changing type, such as tank to tankless, which often needs new venting and a larger gas line.',
    ],
    leftOut: ['Venting and gas piping changes', 'A new electrical circuit', 'Expansion tank, drain pan and leak sensor', 'Permit and inspection fees', 'Disposal of the old tank'],
    related: ['water-heater-sizing', 'copper-water-supply', 'pex-water-supply'],
    faqs: [
      { q: 'Is tankless just a swap for a tank?', a: 'Usually not. This page prices the heater, a valve and the copper only. Price the venting and any gas line upgrade on top before you send the quote.' },
    ],
  },
  {
    slug: 'basement-finishing',
    templateId: 'basement-finish',
    title: 'Basement finishing cost calculator for Canada',
    description: 'Price a basement finish by square foot and province: framing, insulation, wiring, drywall, paint, flooring, labour hours and tax. Free for Canadian contractors, no signup.',
    heading: 'Basement finishing calculator',
    intro: 'Set the floor area, then your province, labour rate and markup. The calculator prices framing, insulation, basic wiring, drywall, paint and flooring for an open layout.',
    priceFactors: [
      'Layout. Bedrooms, closets and bulkheads add framing, drywall and doors that floor area alone does not show.',
      'Ceiling type, and how much ductwork and plumbing has to be boxed in.',
      'Who does the wiring. Every hour here is at one labour rate, so swap in your electrician’s price if you sub it out.',
    ],
    leftOut: ['A bathroom, bar or any plumbing', 'Doors, trim, stairs and egress windows', 'Moisture repair and slab levelling', 'Heating and ventilation changes', 'Permit and inspection fees'],
    related: ['wall-framing', 'drywall', 'residential-wiring-takeoff'],
    faqs: [
      { q: 'Can I use this price per square foot on any basement?', a: 'Only as a first look. It assumes an open layout with no bathroom. Add rooms, doors and plumbing as separate lines once you have walked the job.' },
    ],
  },
];

/** The money calculators that aren't about one job. Each has its own page under /free-calculators. */
export const MONEY_PAGES = [
  {
    slug: 'quote-check',
    title: 'Free quote check for Canadian contractors',
    description: 'Check a quote before you send it: margin after materials and labour, sales tax for your province, holdback, and the usual parts missing from your list. No login, no upload.',
    heading: 'Free quote check',
    intro: 'Type in a quote you sent or are about to send. You see what it leaves you, whether the tax is right and which usual parts are missing.',
  },
  {
    slug: 'holdback',
    title: 'Holdback calculator for Canadian contractors',
    description: 'Work out the holdback on a progress bill, the tax on it and what is due now and later. Holdback rules for Saskatchewan, Alberta, BC and Ontario, with the Act cited.',
    heading: 'Holdback calculator',
    intro: 'Enter the work on this bill. You get what the client keeps, what they owe today and what you still have to collect when the holdback is released.',
  },
  {
    slug: 'markup-margin-hourly-rate',
    title: 'Markup vs margin and hourly rate calculator for contractors',
    description: 'See the margin your markup really leaves, the markup you need for the margin you want, and the hourly rate that covers CPP, EI, WCB, overhead and unbilled time.',
    heading: 'Markup, margin and hourly rate',
    intro: 'A 20% markup is not a 20% margin, and a $40 wage does not cost you $40. Put your own numbers in.',
  },
  {
    slug: 'progress-billing-change-order',
    title: 'Progress billing calculator and change order template',
    description: 'Work out a progress claim with holdback and tax, then price a change order and print a one-page form for the client to sign. Free for Canadian contractors.',
    heading: 'Progress billing and change orders',
    intro: 'Work out what to bill this month, then price the extra work and print a form for the client to sign before you start it.',
  },
] as const;

/** Code and sizing calculators worth a link from the main page. The rest are in /tools. */
export const SUPPORTING_TOOLS = ['voltage-drop', 'conductor-size', 'conduit-fill'] as const;
