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
  { id: 'el-emt-12', trade: 'Electrical', category: 'Material', description: '1/2" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 11.25, labour_hours_per_unit: 0.22 },
  { id: 'el-emt-34', trade: 'Electrical', category: 'Material', description: '3/4" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 14.5, labour_hours_per_unit: 0.25 },
  { id: 'el-emt-1', trade: 'Electrical', category: 'Material', description: '1" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 21.0, labour_hours_per_unit: 0.32 },
  { id: 'el-emt-114', trade: 'Electrical', category: 'Material', description: '1-1/4" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 29.5, labour_hours_per_unit: 0.38 },
  { id: 'el-emt-2', trade: 'Electrical', category: 'Material', description: '2" EMT Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 42.0, labour_hours_per_unit: 0.48 },
  { id: 'el-grc-1', trade: 'Electrical', category: 'Material', description: '1" Rigid Galvanized Steel (RGS) Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 54.0, labour_hours_per_unit: 0.55 },
  { id: 'el-grc-2', trade: 'Electrical', category: 'Material', description: '2" Rigid Galvanized Steel (RGS) Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 92.0, labour_hours_per_unit: 0.75 },
  { id: 'el-pvc-1', trade: 'Electrical', category: 'Material', description: '1" Schedule 40 PVC Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 12.0, labour_hours_per_unit: 0.24 },
  { id: 'el-pvc-2', trade: 'Electrical', category: 'Material', description: '2" Schedule 40 PVC Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 26.5, labour_hours_per_unit: 0.35 },
  { id: 'el-pvc-3', trade: 'Electrical', category: 'Material', description: '3" Schedule 40 PVC Conduit (10 ft stick)', unit: 'ea', material_unit_cost: 44.0, labour_hours_per_unit: 0.45 },
  { id: 'el-nmd90-14-2', trade: 'Electrical', category: 'Material', description: '14/2 AWG NMD90 Loomex Cable (per metre)', unit: 'm', material_unit_cost: 1.95, labour_hours_per_unit: 0.035 },
  { id: 'el-nmd90-12-2', trade: 'Electrical', category: 'Material', description: '12/2 AWG NMD90 Loomex Cable (per metre)', unit: 'm', material_unit_cost: 2.65, labour_hours_per_unit: 0.04 },
  { id: 'el-nmd90-12-3', trade: 'Electrical', category: 'Material', description: '12/3 AWG NMD90 Loomex Cable (per metre)', unit: 'm', material_unit_cost: 3.75, labour_hours_per_unit: 0.05 },
  { id: 'el-teck-14-3', trade: 'Electrical', category: 'Material', description: '14/3 AWG Teck90 Armoured Cable (per metre)', unit: 'm', material_unit_cost: 3.9, labour_hours_per_unit: 0.05 },
  { id: 'el-teck-12-3', trade: 'Electrical', category: 'Material', description: '12/3 AWG Teck90 Cable (per metre)', unit: 'm', material_unit_cost: 4.85, labour_hours_per_unit: 0.06 },
  { id: 'el-teck-10-3', trade: 'Electrical', category: 'Material', description: '10/3 AWG Teck90 Cable (per metre)', unit: 'm', material_unit_cost: 6.9, labour_hours_per_unit: 0.08 },
  { id: 'el-teck-8-3', trade: 'Electrical', category: 'Material', description: '8/3 AWG Teck90 Cable (per metre)', unit: 'm', material_unit_cost: 10.4, labour_hours_per_unit: 0.11 },
  { id: 'el-teck-6-3', trade: 'Electrical', category: 'Material', description: '6/3 AWG Teck90 Cable (per metre)', unit: 'm', material_unit_cost: 14.8, labour_hours_per_unit: 0.14 },
  { id: 'el-teck-3-3', trade: 'Electrical', category: 'Material', description: '3/3 AWG Teck90 Feeder Cable (per metre)', unit: 'm', material_unit_cost: 26.5, labour_hours_per_unit: 0.22 },
  { id: 'el-teck-40-3', trade: 'Electrical', category: 'Material', description: '4/0 AWG 3C Teck90 Feeder Cable (per metre)', unit: 'm', material_unit_cost: 38.0, labour_hours_per_unit: 0.28 },
  { id: 'el-rw90-12', trade: 'Electrical', category: 'Material', description: '12 AWG RW90 Stranded Copper Wire (per metre)', unit: 'm', material_unit_cost: 1.15, labour_hours_per_unit: 0.02 },
  { id: 'el-rw90-10', trade: 'Electrical', category: 'Material', description: '10 AWG RW90 Stranded Copper Wire (per metre)', unit: 'm', material_unit_cost: 1.65, labour_hours_per_unit: 0.025 },
  { id: 'el-rw90-6', trade: 'Electrical', category: 'Material', description: '6 AWG RW90 Stranded Copper Wire (per metre)', unit: 'm', material_unit_cost: 3.4, labour_hours_per_unit: 0.04 },
  { id: 'el-cu-6-gnd', trade: 'Electrical', category: 'Material', description: '6 AWG Bare Copper Grounding Conductor (per metre)', unit: 'm', material_unit_cost: 3.15, labour_hours_per_unit: 0.04 },
  { id: 'el-cu-2-gnd', trade: 'Electrical', category: 'Material', description: '2 AWG Bare Copper Grounding Conductor (per metre)', unit: 'm', material_unit_cost: 7.4, labour_hours_per_unit: 0.07 },
  { id: 'el-cu-40-gnd', trade: 'Electrical', category: 'Material', description: '4/0 AWG Bare Copper Grounding Conductor (per metre)', unit: 'm', material_unit_cost: 19.5, labour_hours_per_unit: 0.14 },
  { id: 'el-asm-recept-15', trade: 'Electrical', category: 'Assembly', description: '15A Duplex Receptacle Assembly (box, device, coverplate)', unit: 'ea', material_unit_cost: 22.0, labour_hours_per_unit: 0.75 },
  { id: 'el-asm-recept', trade: 'Electrical', category: 'Assembly', description: '20A Duplex Receptacle Assembly (box, cover, device, trim)', unit: 'ea', material_unit_cost: 28.0, labour_hours_per_unit: 0.85 },
  { id: 'el-asm-gfci-20', trade: 'Electrical', category: 'Assembly', description: '20A GFCI Receptacle Assembly (box, GFCI device, cover)', unit: 'ea', material_unit_cost: 48.0, labour_hours_per_unit: 0.9 },
  { id: 'el-asm-wp-gfci', trade: 'Electrical', category: 'Assembly', description: '20A Weatherproof In-Use GFCI Receptacle Assembly', unit: 'ea', material_unit_cost: 66.0, labour_hours_per_unit: 1.15 },
  { id: 'el-asm-switch-1p', trade: 'Electrical', category: 'Assembly', description: 'Single-Pole 15A/20A Toggle Switch Assembly (box, device, plate)', unit: 'ea', material_unit_cost: 24.0, labour_hours_per_unit: 0.75 },
  { id: 'el-asm-switch-3w', trade: 'Electrical', category: 'Assembly', description: '3-Way Switch Assembly (box, device, plate)', unit: 'ea', material_unit_cost: 29.0, labour_hours_per_unit: 0.95 },
  { id: 'el-asm-occ-sensor', trade: 'Electrical', category: 'Assembly', description: 'Commercial Wall Occupancy / Vacancy Sensor Assembly', unit: 'ea', material_unit_cost: 95.0, labour_hours_per_unit: 1.1 },
  { id: 'el-asm-led-2x4', trade: 'Electrical', category: 'Assembly', description: '2x4 Commercial LED Troffer Fixture & Whip', unit: 'ea', material_unit_cost: 145.0, labour_hours_per_unit: 1.25 },
  { id: 'el-asm-led-4ft', trade: 'Electrical', category: 'Assembly', description: '4ft Commercial LED High/Low Bay Fixture & Whip', unit: 'ea', material_unit_cost: 165.0, labour_hours_per_unit: 1.4 },
  { id: 'el-asm-exit-em', trade: 'Electrical', category: 'Assembly', description: 'LED Emergency Combo Exit Sign & Dual Heads', unit: 'ea', material_unit_cost: 185.0, labour_hours_per_unit: 1.5 },
  { id: 'el-asm-disc-30', trade: 'Electrical', category: 'Assembly', description: '30A 3-Pole Heavy Duty Safety Disconnect Assembly', unit: 'ea', material_unit_cost: 265.0, labour_hours_per_unit: 2.8 },
  { id: 'el-asm-disc-60', trade: 'Electrical', category: 'Assembly', description: '60A 3-Pole Heavy Duty Safety Disconnect Assembly', unit: 'ea', material_unit_cost: 340.0, labour_hours_per_unit: 3.5 },
  { id: 'el-asm-disc-100', trade: 'Electrical', category: 'Assembly', description: '100A 3-Pole Heavy Duty Safety Disconnect Assembly', unit: 'ea', material_unit_cost: 540.0, labour_hours_per_unit: 4.5 },
  { id: 'el-asm-motor-starter', trade: 'Electrical', category: 'Assembly', description: 'NEMA Size 1 Magnetic Motor Starter & HOA Pushbutton', unit: 'ea', material_unit_cost: 480.0, labour_hours_per_unit: 4.0 },
  { id: 'el-asm-vfd-5hp', trade: 'Electrical', category: 'Assembly', description: '5HP Variable Frequency Drive (VFD) & Disconnect Setup', unit: 'ea', material_unit_cost: 1150.0, labour_hours_per_unit: 6.5 },
  { id: 'el-asm-panel-100a', trade: 'Electrical', category: 'Assembly', description: '100A 24-Circuit 120/240V Load Center / Panelboard', unit: 'ea', material_unit_cost: 460.0, labour_hours_per_unit: 5.5 },
  { id: 'el-asm-panel-200a', trade: 'Electrical', category: 'Assembly', description: '200A 42-Circuit 120/240V Panelboard & Main Breaker', unit: 'ea', material_unit_cost: 980.0, labour_hours_per_unit: 8.0 },
  { id: 'el-asm-xfmr-45kva', trade: 'Electrical', category: 'Assembly', description: '45kVA 600V-208Y/120V Dry-Type Step-Down Transformer', unit: 'ea', material_unit_cost: 2850.0, labour_hours_per_unit: 10.0 },
  { id: 'el-asm-ev-l2', trade: 'Electrical', category: 'Assembly', description: '48A Level 2 EV Charger Circuit & Pedestal/Wall Mount', unit: 'ea', material_unit_cost: 920.0, labour_hours_per_unit: 4.5 },
  { id: 'el-asm-gen-ts', trade: 'Electrical', category: 'Assembly', description: '200A Automatic Transfer Switch (ATS) & Standby Tie-In', unit: 'ea', material_unit_cost: 2450.0, labour_hours_per_unit: 9.0 },
  { id: 'hv-duct-galv', trade: 'HVAC', category: 'Material', description: 'Galvanized Rectangular Ductwork (per sq ft)', unit: 'sqft', material_unit_cost: 9.5, labour_hours_per_unit: 0.18 },
  { id: 'hv-duct-insulated', trade: 'HVAC', category: 'Material', description: 'Insulated Rectangular Sheet Metal Duct (per sq ft)', unit: 'sqft', material_unit_cost: 13.75, labour_hours_per_unit: 0.22 },
  { id: 'hv-spiral-6', trade: 'HVAC', category: 'Material', description: '6" Galvanized Spiral Duct (per metre)', unit: 'm', material_unit_cost: 16.5, labour_hours_per_unit: 0.19 },
  { id: 'hv-spiral-8', trade: 'HVAC', category: 'Material', description: '8" Galvanized Spiral Duct (per metre)', unit: 'm', material_unit_cost: 22.0, labour_hours_per_unit: 0.24 },
  { id: 'hv-spiral-12', trade: 'HVAC', category: 'Material', description: '12" Galvanized Spiral Duct (per metre)', unit: 'm', material_unit_cost: 34.0, labour_hours_per_unit: 0.32 },
  { id: 'hv-flex-6', trade: 'HVAC', category: 'Material', description: '6" Insulated Flexible Duct (per metre)', unit: 'm', material_unit_cost: 8.9, labour_hours_per_unit: 0.1 },
  { id: 'hv-flex-8', trade: 'HVAC', category: 'Material', description: '8" Insulated Flexible Duct (per metre)', unit: 'm', material_unit_cost: 11.5, labour_hours_per_unit: 0.12 },
  { id: 'hv-flex-10', trade: 'HVAC', category: 'Material', description: '10" Insulated Flexible Duct (per metre)', unit: 'm', material_unit_cost: 14.5, labour_hours_per_unit: 0.14 },
  { id: 'hv-lineset-38-34', trade: 'HVAC', category: 'Material', description: '3/8" x 3/4" Insulated Copper Refrigerant Lineset (per metre)', unit: 'm', material_unit_cost: 18.5, labour_hours_per_unit: 0.16 },
  { id: 'hv-damper-vol', trade: 'HVAC', category: 'Material', description: 'Manual Balancing Volume Damper (round/rect)', unit: 'ea', material_unit_cost: 42.0, labour_hours_per_unit: 0.55 },
  { id: 'hv-damper-fire', trade: 'HVAC', category: 'Material', description: '1.5-Hr UL Fire / Smoke Damper', unit: 'ea', material_unit_cost: 165.0, labour_hours_per_unit: 1.35 },
  { id: 'hv-diffuser', trade: 'HVAC', category: 'Material', description: '24"x24" T-Bar Supply Diffuser', unit: 'ea', material_unit_cost: 68.0, labour_hours_per_unit: 0.75 },
  { id: 'hv-return-grille', trade: 'HVAC', category: 'Material', description: '24"x24" Filter Return Air Grille', unit: 'ea', material_unit_cost: 84.0, labour_hours_per_unit: 0.75 },
  { id: 'hv-asm-rtu-curb', trade: 'HVAC', category: 'Assembly', description: 'Roof Curb & Weatherproof Flashing Assembly', unit: 'ea', material_unit_cost: 790.0, labour_hours_per_unit: 5.5 },
  { id: 'hv-asm-furnace-he', trade: 'HVAC', category: 'Assembly', description: '96% High-Efficiency Gas Furnace & Venting Assembly', unit: 'ea', material_unit_cost: 2450.0, labour_hours_per_unit: 9.0 },
  { id: 'hv-asm-ac-3ton', trade: 'HVAC', category: 'Assembly', description: '3-Ton Split AC Condenser & Evap Coil Assembly', unit: 'ea', material_unit_cost: 3200.0, labour_hours_per_unit: 10.5 },
  { id: 'hv-asm-hp-cold', trade: 'HVAC', category: 'Assembly', description: 'Cold-Climate Heat Pump Condenser & Air Handler Assembly', unit: 'ea', material_unit_cost: 4950.0, labour_hours_per_unit: 13.0 },
  { id: 'hv-asm-minisplit', trade: 'HVAC', category: 'Assembly', description: 'Single-Zone Ductless Mini-Split Heat Pump Assembly', unit: 'ea', material_unit_cost: 2150.0, labour_hours_per_unit: 7.5 },
  { id: 'hv-asm-mua-gas', trade: 'HVAC', category: 'Assembly', description: 'Commercial Gas Make-Up Air Unit (MUA) Rigging & Hookup', unit: 'ea', material_unit_cost: 6800.0, labour_hours_per_unit: 16.0 },
  { id: 'hv-asm-hrv-erv', trade: 'HVAC', category: 'Assembly', description: 'Commercial HRV / ERV Heat Recovery Ventilator Assembly', unit: 'ea', material_unit_cost: 2900.0, labour_hours_per_unit: 8.5 },
  { id: 'hv-asm-exhaust-fan', trade: 'HVAC', category: 'Assembly', description: 'Upblast / Wall Exhaust Fan & Backdraft Damper Assembly', unit: 'ea', material_unit_cost: 860.0, labour_hours_per_unit: 4.5 },
  { id: 'hv-asm-stat-smart', trade: 'HVAC', category: 'Assembly', description: 'Wi-Fi / BACnet Programmable Thermostat & Stat Wire', unit: 'ea', material_unit_cost: 240.0, labour_hours_per_unit: 1.8 },
  { id: 'hv-asm-tab-balance', trade: 'HVAC', category: 'Assembly', description: 'Airflow Testing, Adjusting & Balancing (TAB) / Startup', unit: 'ls', material_unit_cost: 150.0, labour_hours_per_unit: 5.0 },
  { id: 'pl-pex-12', trade: 'Plumbing', category: 'Material', description: '1/2" PEX-A Tubing (per metre)', unit: 'm', material_unit_cost: 1.75, labour_hours_per_unit: 0.04 },
  { id: 'pl-pex-34', trade: 'Plumbing', category: 'Material', description: '3/4" PEX-A Tubing (per metre)', unit: 'm', material_unit_cost: 2.4, labour_hours_per_unit: 0.05 },
  { id: 'pl-pex-1', trade: 'Plumbing', category: 'Material', description: '1" PEX-A Tubing (per metre)', unit: 'm', material_unit_cost: 3.6, labour_hours_per_unit: 0.065 },
  { id: 'pl-cu-34-l', trade: 'Plumbing', category: 'Material', description: '3/4" Type L Hard Copper Pipe (per metre)', unit: 'm', material_unit_cost: 11.5, labour_hours_per_unit: 0.14 },
  { id: 'pl-cu-1-l', trade: 'Plumbing', category: 'Material', description: '1" Type L Hard Copper Pipe (per metre)', unit: 'm', material_unit_cost: 16.0, labour_hours_per_unit: 0.18 },
  { id: 'pl-abs-15', trade: 'Plumbing', category: 'Material', description: '1-1/2" Schedule 40 ABS DWV Pipe (per metre)', unit: 'm', material_unit_cost: 5.5, labour_hours_per_unit: 0.1 },
  { id: 'pl-abs-2', trade: 'Plumbing', category: 'Material', description: '2" Schedule 40 ABS DWV Pipe (per metre)', unit: 'm', material_unit_cost: 7.25, labour_hours_per_unit: 0.12 },
  { id: 'pl-abs-3', trade: 'Plumbing', category: 'Material', description: '3" Schedule 40 ABS DWV Pipe (per metre)', unit: 'm', material_unit_cost: 11.8, labour_hours_per_unit: 0.17 },
  { id: 'pl-abs-4', trade: 'Plumbing', category: 'Material', description: '4" Schedule 40 ABS DWV Pipe (per metre)', unit: 'm', material_unit_cost: 16.8, labour_hours_per_unit: 0.22 },
  { id: 'pl-valve-34-ball', trade: 'Plumbing', category: 'Material', description: '3/4" Full-Port Brass Ball Valve', unit: 'ea', material_unit_cost: 24.0, labour_hours_per_unit: 0.55 },
  { id: 'pl-valve-1-ball', trade: 'Plumbing', category: 'Material', description: '1" Full-Port Brass Ball Valve', unit: 'ea', material_unit_cost: 36.0, labour_hours_per_unit: 0.65 },
  { id: 'pl-asm-wc', trade: 'Plumbing', category: 'Assembly', description: 'Commercial Floor-Mount Toilet & Wax Ring Assembly', unit: 'ea', material_unit_cost: 420.0, labour_hours_per_unit: 3.2 },
  { id: 'pl-asm-urinal', trade: 'Plumbing', category: 'Assembly', description: 'Wall-Hung Commercial Urinal & Flush Valve Assembly', unit: 'ea', material_unit_cost: 560.0, labour_hours_per_unit: 3.5 },
  { id: 'pl-asm-lav', trade: 'Plumbing', category: 'Assembly', description: 'Commercial Sink, Faucet, Trap & Supplies Assembly', unit: 'ea', material_unit_cost: 365.0, labour_hours_per_unit: 2.8 },
  { id: 'pl-asm-hwt-50', trade: 'Plumbing', category: 'Assembly', description: '50-Gal Commercial / High-Recovery Hot Water Tank Assembly', unit: 'ea', material_unit_cost: 1480.0, labour_hours_per_unit: 6.0 },
  { id: 'pl-asm-backflow', trade: 'Plumbing', category: 'Assembly', description: '3/4" RPZ / Dual-Check Backflow Preventer Assembly', unit: 'ea', material_unit_cost: 310.0, labour_hours_per_unit: 2.2 },
  { id: 'gn-strut-10', trade: 'General', category: 'Material', description: '1-5/8" Slotted Strut Channel (10 ft stick)', unit: 'ea', material_unit_cost: 32.0, labour_hours_per_unit: 0.35 },
  { id: 'gn-strut-deep', trade: 'General', category: 'Material', description: '1-5/8"x3-1/4" Deep Slotted Strut Channel (10 ft stick)', unit: 'ea', material_unit_cost: 54.0, labour_hours_per_unit: 0.45 },
  { id: 'gn-rod-38', trade: 'General', category: 'Material', description: '3/8" Threaded Rod & Coupler/Hardware (10 ft)', unit: 'ea', material_unit_cost: 18.0, labour_hours_per_unit: 0.2 },
  { id: 'gn-anchor-wedge', trade: 'General', category: 'Material', description: '1/2"x4-1/2" Concrete Wedge Anchor', unit: 'ea', material_unit_cost: 3.1, labour_hours_per_unit: 0.1 },
  { id: 'gn-core-4in', trade: 'General', category: 'Assembly', description: '4" Concrete Core Drill Penetration (block/slab)', unit: 'ea', material_unit_cost: 85.0, labour_hours_per_unit: 1.75 },
  { id: 'gn-asm-firestop', trade: 'General', category: 'Assembly', description: 'UL Firestop Penetration Seal Assembly (sleeve + sealant)', unit: 'ea', material_unit_cost: 46.0, labour_hours_per_unit: 0.65 },
  { id: 'gn-asm-trench-m', trade: 'General', category: 'Assembly', description: 'Trenching, Bedding Sand & Backfill (per metre)', unit: 'm', material_unit_cost: 14.0, labour_hours_per_unit: 0.35 },
  { id: 'gn-asm-loto-safety', trade: 'General', category: 'Assembly', description: 'Lockout/Tagout (LOTO), Confined Entry & Safety Plan', unit: 'ls', material_unit_cost: 120.0, labour_hours_per_unit: 3.0 },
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
