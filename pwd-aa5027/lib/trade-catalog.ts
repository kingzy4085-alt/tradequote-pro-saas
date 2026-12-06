import type { EstimateLine } from '@/lib/estimate-math';

export type TradeCategory = 'All' | 'Electrical' | 'Plumbing' | 'HVAC' | 'General';

export interface CatalogMaterial {
  id: string;
  trade: Exclude<TradeCategory, 'All'>;
  category: 'Material' | 'Assembly';
  description: string;
  unit: string;
  material_unit_cost: number;
  labour_hours_per_unit: number;
}

export const TRADES: TradeCategory[] = ['All', 'Electrical', 'Plumbing', 'HVAC', 'General'];

export const TRADE_CATALOG: CatalogMaterial[] = [
  // Electrical — Materials & Assemblies
  { id: 'el-emt-34', trade: 'Electrical', category: 'Material', description: '3/4" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 14.5, labour_hours_per_unit: 0.25 },
  { id: 'el-emt-1', trade: 'Electrical', category: 'Material', description: '1" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 21.0, labour_hours_per_unit: 0.32 },
  { id: 'el-pvc-2', trade: 'Electrical', category: 'Material', description: '2" Schedule 40 PVC Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 26.5, labour_hours_per_unit: 0.35 },
  { id: 'el-teck-12-3', trade: 'Electrical', category: 'Material', description: '12/3 AWG Teck90 Cable (per metre)', unit: 'm', material_unit_cost: 4.85, labour_hours_per_unit: 0.06 },
  { id: 'el-teck-40-3', trade: 'Electrical', category: 'Material', description: '4/0 AWG 3C Teck90 Feeder Cable (per metre)', unit: 'm', material_unit_cost: 38.0, labour_hours_per_unit: 0.28 },
  { id: 'el-cu-40-gnd', trade: 'Electrical', category: 'Material', description: '4/0 AWG Bare Copper Grounding Conductor (per metre)', unit: 'm', material_unit_cost: 19.5, labour_hours_per_unit: 0.14 },
  { id: 'el-asm-recept', trade: 'Electrical', category: 'Assembly', description: '20A Duplex Receptacle Assembly (box, cover, device, trim)', unit: 'ea', material_unit_cost: 28.0, labour_hours_per_unit: 0.85 },
  { id: 'el-asm-disc-60', trade: 'Electrical', category: 'Assembly', description: '60A 3-Pole Heavy Duty Safety Disconnect Assembly', unit: 'ea', material_unit_cost: 340.0, labour_hours_per_unit: 3.5 },
  { id: 'el-asm-led-4ft', trade: 'Electrical', category: 'Assembly', description: '4ft Commercial LED High/Low Bay Fixture & Whip', unit: 'ea', material_unit_cost: 165.0, labour_hours_per_unit: 1.4 },

  // Plumbing — Materials & Assemblies
  { id: 'pl-pex-34', trade: 'Plumbing', category: 'Material', description: '3/4" PEX-A Tubing (per metre)', unit: 'm', material_unit_cost: 2.4, labour_hours_per_unit: 0.05 },
  { id: 'pl-abs-2', trade: 'Plumbing', category: 'Material', description: '2" Schedule 40 ABS DWV Pipe (per metre)', unit: 'm', material_unit_cost: 7.25, labour_hours_per_unit: 0.12 },
  { id: 'pl-abs-4', trade: 'Plumbing', category: 'Material', description: '4" Schedule 40 ABS DWV Pipe (per metre)', unit: 'm', material_unit_cost: 16.8, labour_hours_per_unit: 0.22 },
  { id: 'pl-valve-34-ball', trade: 'Plumbing', category: 'Material', description: '3/4" Full-Port Brass Ball Valve', unit: 'ea', material_unit_cost: 24.0, labour_hours_per_unit: 0.55 },
  { id: 'pl-asm-wc', trade: 'Plumbing', category: 'Assembly', description: 'Commercial Floor-Mount Toilet & Wax Ring Assembly', unit: 'ea', material_unit_cost: 420.0, labour_hours_per_unit: 3.2 },
  { id: 'pl-asm-lav', trade: 'Plumbing', category: 'Assembly', description: 'Commercial Sink, Faucet, Trap & Supplies Assembly', unit: 'ea', material_unit_cost: 365.0, labour_hours_per_unit: 2.8 },

  // HVAC — Materials & Assemblies
  { id: 'hv-duct-galv', trade: 'HVAC', category: 'Material', description: 'Galvanized Rectangular Ductwork (per sq ft)', unit: 'sqft', material_unit_cost: 9.5, labour_hours_per_unit: 0.18 },
  { id: 'hv-spiral-8', trade: 'HVAC', category: 'Material', description: '8" Galvanized Spiral Duct (per metre)', unit: 'm', material_unit_cost: 22.0, labour_hours_per_unit: 0.24 },
  { id: 'hv-flex-8', trade: 'HVAC', category: 'Material', description: '8" Insulated Flexible Duct (per metre)', unit: 'm', material_unit_cost: 11.5, labour_hours_per_unit: 0.12 },
  { id: 'hv-diffuser', trade: 'HVAC', category: 'Material', description: '24"x24" T-Bar Supply Diffuser', unit: 'ea', material_unit_cost: 68.0, labour_hours_per_unit: 0.75 },
  { id: 'hv-asm-rtu-curb', trade: 'HVAC', category: 'Assembly', description: 'Roof Curb & Weatherproof Flashing Assembly', unit: 'ea', material_unit_cost: 790.0, labour_hours_per_unit: 5.5 },

  // General — Materials & Assemblies
  { id: 'gn-strut-10', trade: 'General', category: 'Material', description: '1-5/8" Slotted Strut Channel (10 ft stick)', unit: 'ea', material_unit_cost: 32.0, labour_hours_per_unit: 0.35 },
  { id: 'gn-anchor-wedge', trade: 'General', category: 'Material', description: '1/2"x4-1/2" Concrete Wedge Anchor', unit: 'ea', material_unit_cost: 3.1, labour_hours_per_unit: 0.1 },
  { id: 'gn-asm-firestop', trade: 'General', category: 'Assembly', description: 'UL Firestop Penetration Seal Assembly (sleeve + sealant)', unit: 'ea', material_unit_cost: 46.0, labour_hours_per_unit: 0.65 },
  { id: 'gn-asm-mobilize', trade: 'General', category: 'Assembly', description: 'Site Mobilization, Safety Setup & Demobilization', unit: 'ls', material_unit_cost: 250.0, labour_hours_per_unit: 4.0 },
];

export function calcVoltageDropPct(params: {
  voltage: number;
  currentAmps: number;
  oneWayLengthMeters: number;
  ohmsPerKm: number;
  threePhase: boolean;
}): { voltsDrop: number; percentDrop: number } {
  const v = Math.max(params.voltage, 1);
  const i = Math.max(params.currentAmps, 0);
  const km = Math.max(params.oneWayLengthMeters, 0) / 1000;
  const r = Math.max(params.ohmsPerKm, 0);
  const factor = params.threePhase ? Math.sqrt(3) : 2;
  const voltsDrop = i * r * km * factor;
  const percentDrop = (voltsDrop / v) * 100;
  return {
    voltsDrop: Math.round(voltsDrop * 100) / 100,
    percentDrop: Math.round(percentDrop * 100) / 100,
  };
}

export function calcAmpsFromPower(params: {
  powerWatts: number;
  voltage: number;
  powerFactor: number;
  threePhase: boolean;
}): { amps: number } {
  const v = Math.max(params.voltage, 1);
  const pf = Math.min(Math.max(params.powerFactor, 0.1), 1);
  const denom = params.threePhase ? Math.sqrt(3) * v * pf : v * pf;
  const amps = Math.max(params.powerWatts, 0) / denom;
  return { amps: Math.round(amps * 100) / 100 };
}

export function toEstimateLineFromCatalog(item: CatalogMaterial, qty = 1): EstimateLine {
  return {
    description: item.description,
    quantity: qty,
    unit: item.unit,
    material_unit_cost: item.material_unit_cost,
    labour_hours_per_unit: item.labour_hours_per_unit,
  };
}