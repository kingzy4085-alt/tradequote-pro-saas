// Every calculator, in the order the tools page shows them. Consumers use only the exports below:
// CALCULATORS, getCalculator, defaultInput, runCalculator, inputSchema and numberInput.
//
// Order: electrical, building takeoff, mechanical, plumbing, then site and rentals.
import type { CalcInput, CalcValue, Calculator } from './types';
import { boxFill } from './calculators/box-fill';
import { concreteFootingWall } from './calculators/concrete-footing-wall';
import { concretePiles } from './calculators/concrete-piles';
import { concreteSlab } from './calculators/concrete-slab';
import { conductorSize } from './calculators/conductor-size';
import { conduitFill } from './calculators/conduit-fill';
import { drywall } from './calculators/drywall';
import { dwellingLoad } from './calculators/dwelling-load';
import { evChargerCircuit } from './calculators/ev-charger-circuit';
import { flooring } from './calculators/flooring';
import { heatLoss } from './calculators/heat-loss';
import { acReplacement, heatPumpReplacement, miniSplitInstallation, roundDuctTakeoff, registerTakeoff, bathFanInstallation, hrvInstallation, thermostatReplacement, refrigerantLineset } from './calculators/hvac-batch';
import { siteServicesSetup,wasteBinRental,portableToiletRental,scaffoldRental,scissorLiftRental,boomLiftRental,miniExcavatorRental,interiorAccessPackage,exteriorAccessPackage,demolitionSitePackage } from './calculators/general-batch';
import { insulation } from './calculators/insulation';
import { lightingLayout } from './calculators/lighting-layout';
import { motorCircuit } from './calculators/motor-circuit';
import { paint } from './calculators/paint';
import { residentialWiringTakeoff } from './calculators/residential-wiring-takeoff';
import { roofing } from './calculators/roofing';
import { transformerSizing } from './calculators/transformer-sizing';
import { voltageDrop } from './calculators/voltage-drop';
import { wallFraming } from './calculators/wall-framing';
import { waterHeaterSizing } from './calculators/water-heater-sizing';
import { pexWaterSupply } from './calculators/pex-water-supply';
import { copperWaterSupply } from './calculators/copper-water-supply';
import { absDwvTakeoff } from './calculators/abs-dwv-takeoff';
import { toiletReplacement } from './calculators/toilet-replacement';
import { vanityFaucetReplacement } from './calculators/vanity-faucet-replacement';
import { kitchenFaucetReplacement } from './calculators/kitchen-faucet-replacement';
import { sumpPumpInstallation } from './calculators/sump-pump-installation';
import { backwaterValveInstallation } from './calculators/backwater-valve-installation';
import { laundryOutdoorRoughIn } from './calculators/laundry-outdoor-rough-in';
import { atticWallInsulation } from './calculators/attic-wall-insulation';
import { concreteStepsRebar } from './calculators/concrete-steps-rebar';
import { drywallFinishing } from './calculators/drywall-finishing';
import { exteriorTrimPaint } from './calculators/exterior-trim-paint';
import { floorJoistTakeoff } from './calculators/floor-joist-takeoff';
import { hvacAirflowDuct } from './calculators/hvac-airflow-duct';
import { pipeWaterCapacity } from './calculators/pipe-water-capacity';
import { plumbingPipeTakeoff } from './calculators/plumbing-pipe-takeoff';
import { roofFlashingVenting } from './calculators/roof-flashing-venting';
import { siteHaulEquipment } from './calculators/site-haul-equipment';
import { tileSubfloorTakeoff } from './calculators/tile-subfloor-takeoff';
import { baseboardRadiation, coolingLoad, deckFraming, ductVelocity, furnaceSizing, greaseInterceptor, heatPumpBackup, loadAmperage, radiantLoop, retainingWall, roofFraming, stairStringer } from './calculators/standalone-batch';

export type * from './types';
export { numberInput } from './common';

export const CALCULATORS: readonly Calculator[] = [
  voltageDrop,
  conductorSize,
  conduitFill,
  boxFill,
  motorCircuit,
  dwellingLoad,
  residentialWiringTakeoff,
  evChargerCircuit,
  transformerSizing,
  lightingLayout,
  loadAmperage,
  concreteSlab,
  concreteFootingWall,
  concretePiles,
  concreteStepsRebar,
  retainingWall,
  wallFraming,
  floorJoistTakeoff,
  roofFraming,
  deckFraming,
  stairStringer,
  roofing,
  roofFlashingVenting,
  insulation,
  atticWallInsulation,
  drywall,
  drywallFinishing,
  paint,
  exteriorTrimPaint,
  flooring,
  tileSubfloorTakeoff,
  heatLoss,
  acReplacement,
  heatPumpReplacement,
  miniSplitInstallation,
  roundDuctTakeoff,
  registerTakeoff,
  bathFanInstallation,
  hrvInstallation,
  thermostatReplacement,
  refrigerantLineset,
  hvacAirflowDuct,
  ductVelocity,
  coolingLoad,
  furnaceSizing,
  heatPumpBackup,
  baseboardRadiation,
  waterHeaterSizing,
  pexWaterSupply,
  copperWaterSupply,
  absDwvTakeoff,
  toiletReplacement,
  vanityFaucetReplacement,
  kitchenFaucetReplacement,
  sumpPumpInstallation,
  backwaterValveInstallation,
  laundryOutdoorRoughIn,
  plumbingPipeTakeoff,
  pipeWaterCapacity,
  radiantLoop,
  greaseInterceptor,
  siteHaulEquipment,
  siteServicesSetup,
  wasteBinRental,
  portableToiletRental,
  scaffoldRental,
  scissorLiftRental,
  boomLiftRental,
  miniExcavatorRental,
  interiorAccessPackage,
  exteriorAccessPackage,
  demolitionSitePackage,
];

export function getCalculator(id: string): Calculator | undefined {
  return CALCULATORS.find((c) => c.id === id);
}

/** Each field's default, which is what a fresh form shows. */
export function defaultInput(calc: Calculator): CalcInput {
  return Object.fromEntries(calc.fields.map((f) => [f.key, f.default])) as Record<string, CalcValue>;
}

/** Runs a calculator by id, or returns null for an unknown id. */
export function runCalculator(id: string, input: CalcInput): ReturnType<Calculator['run']> | null {
  const calc = getCalculator(id);
  return calc ? calc.run({ ...defaultInput(calc), ...input }) : null;
}

/** JSON Schema for a calculator's input, for the AI assistant's tool definitions. */
export function inputSchema(calc: Calculator): { type: 'object'; properties: Record<string, object>; additionalProperties: false } {
  const properties: Record<string, object> = {};
  for (const f of calc.fields) {
    const description = [f.label, f.unit ? `(${f.unit})` : '', f.help ?? ''].filter(Boolean).join(' ');
    if (f.type === 'number') properties[f.key] = { type: 'number', description, ...(f.min !== undefined ? { minimum: f.min } : {}), ...(f.max !== undefined ? { maximum: f.max } : {}) };
    else if (f.type === 'boolean') properties[f.key] = { type: 'boolean', description };
    else properties[f.key] = { type: 'string', description, enum: (f.options ?? []).map((o) => o.value) };
  }
  return { type: 'object', properties, additionalProperties: false };
}

