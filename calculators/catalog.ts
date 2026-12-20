/**
 * THE CALCULATORS. This one file decides every calculator the app offers: the estimates page, the
 * estimate editor, the public /tools pages and the AI assistant all read it (through lib/calc/registry.ts).
 *
 * Locked: four trades, exactly ten calculators each, in this order. tests/calculator-catalog.test.ts
 * fails if a trade is added or dropped, or if any trade has more or fewer than ten.
 * To swap one, replace it in place: take one out, put one in.
 */
import type { Calculator } from '@/lib/calc/types';

// Electrical
import { voltageDrop } from '@/lib/calc/calculators/voltage-drop';
import { conductorSize } from '@/lib/calc/calculators/conductor-size';
import { conduitFill } from '@/lib/calc/calculators/conduit-fill';
import { boxFill } from '@/lib/calc/calculators/box-fill';
import { motorCircuit } from '@/lib/calc/calculators/motor-circuit';
import { dwellingLoad } from '@/lib/calc/calculators/dwelling-load';
import { residentialWiringTakeoff } from '@/lib/calc/calculators/residential-wiring-takeoff';
import { evChargerCircuit } from '@/lib/calc/calculators/ev-charger-circuit';
import { transformerSizing } from '@/lib/calc/calculators/transformer-sizing';
import { lightingLayout } from '@/lib/calc/calculators/lighting-layout';
// Plumbing
import { plumbingPipeTakeoff } from '@/lib/calc/calculators/plumbing-pipe-takeoff';
import { pexWaterSupply } from '@/lib/calc/calculators/pex-water-supply';
import { copperWaterSupply } from '@/lib/calc/calculators/copper-water-supply';
import { absDwvTakeoff } from '@/lib/calc/calculators/abs-dwv-takeoff';
import { waterHeaterSizing } from '@/lib/calc/calculators/water-heater-sizing';
import { toiletReplacement } from '@/lib/calc/calculators/toilet-replacement';
import { sumpPumpInstallation } from '@/lib/calc/calculators/sump-pump-installation';
import { backwaterValveInstallation } from '@/lib/calc/calculators/backwater-valve-installation';
import { laundryOutdoorRoughIn } from '@/lib/calc/calculators/laundry-outdoor-rough-in';
// HVAC
import { heatLoss } from '@/lib/calc/calculators/heat-loss';
import { hvacAirflowDuct } from '@/lib/calc/calculators/hvac-airflow-duct';
import { acReplacement, heatPumpReplacement, hrvInstallation, miniSplitInstallation, refrigerantLineset, roundDuctTakeoff } from '@/lib/calc/calculators/hvac-batch';
// General
import { concreteSlab } from '@/lib/calc/calculators/concrete-slab';
import { concreteFootingWall } from '@/lib/calc/calculators/concrete-footing-wall';
import { wallFraming } from '@/lib/calc/calculators/wall-framing';
import { floorJoistTakeoff } from '@/lib/calc/calculators/floor-joist-takeoff';
import { drywall } from '@/lib/calc/calculators/drywall';
import { insulation } from '@/lib/calc/calculators/insulation';
import { roofing } from '@/lib/calc/calculators/roofing';
import { flooring } from '@/lib/calc/calculators/flooring';
// Shared file: two HVAC, one plumbing and two general
import { deckFraming, furnaceSizing, heatPumpBackup, radiantLoop, roofFraming } from '@/lib/calc/calculators/standalone-batch';

export const CALCULATOR_TRADES = ['electrical', 'plumbing', 'hvac', 'general'] as const;
export type CalculatorTrade = (typeof CALCULATOR_TRADES)[number];

export const CALCULATOR_TRADE_LABEL: Record<CalculatorTrade, string> = {
  electrical: 'Electrical',
  plumbing: 'Plumbing',
  hvac: 'HVAC',
  general: 'General Carpenter',
};

export const CALCULATOR_CATALOG: Record<CalculatorTrade, readonly Calculator[]> = {
  electrical: [
    residentialWiringTakeoff,
    dwellingLoad,
    evChargerCircuit,
    voltageDrop,
    conductorSize,
    conduitFill,
    boxFill,
    motorCircuit,
    transformerSizing,
    lightingLayout,
  ],
  plumbing: [
    plumbingPipeTakeoff,
    pexWaterSupply,
    copperWaterSupply,
    absDwvTakeoff,
    waterHeaterSizing,
    radiantLoop,
    sumpPumpInstallation,
    backwaterValveInstallation,
    laundryOutdoorRoughIn,
    toiletReplacement,
  ],
  hvac: [
    heatLoss,
    furnaceSizing,
    heatPumpReplacement,
    heatPumpBackup,
    acReplacement,
    miniSplitInstallation,
    hvacAirflowDuct,
    roundDuctTakeoff,
    hrvInstallation,
    refrigerantLineset,
  ],
  general: [
    concreteSlab,
    concreteFootingWall,
    wallFraming,
    floorJoistTakeoff,
    roofFraming,
    deckFraming,
    drywall,
    insulation,
    roofing,
    flooring,
  ],
};

/** How many each trade must have. */
export const CALCULATORS_PER_TRADE = 10;
