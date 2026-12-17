// The electrical jobs with their own public quote calculator page. Each one opens the shared quote builder on a template.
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
  },
];
