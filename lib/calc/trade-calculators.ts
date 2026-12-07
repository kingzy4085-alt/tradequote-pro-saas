// lib/calc/trade-calculators.ts
// Calculators per trade, built for estimates. Each returns numbers plus a note.
// Code-based values (allowances, limits) are inputs the company can change, since
// provinces adopt different code editions. Always verify against the adopted code.

export type Trade = 'electrical' | 'hvac' | 'plumbing' | 'carpentry' | 'general';
export type Result = { value: number; unit: string; detail: Record<string, number>; note?: string };
const r2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Provincial tax (2026, Canada; CRA GST/HST table and provincial sites, checked Dec 2026) ----------
export const PROVINCIAL_TAX_2026: Record<string, { gst: number; pst: number; hst: number; label: string }> = {
  AB: { gst: 5, pst: 0, hst: 0, label: 'GST' },          BC: { gst: 5, pst: 7, hst: 0, label: 'GST+PST' },
  MB: { gst: 5, pst: 7, hst: 0, label: 'GST+RST' },      NB: { gst: 0, pst: 0, hst: 15, label: 'HST' },
  NL: { gst: 0, pst: 0, hst: 15, label: 'HST' },         NS: { gst: 0, pst: 0, hst: 14, label: 'HST' },
  NT: { gst: 5, pst: 0, hst: 0, label: 'GST' },          NU: { gst: 5, pst: 0, hst: 0, label: 'GST' },
  ON: { gst: 0, pst: 0, hst: 13, label: 'HST' },         PE: { gst: 0, pst: 0, hst: 15, label: 'HST' },
  QC: { gst: 5, pst: 9.975, hst: 0, label: 'GST+QST' },  SK: { gst: 5, pst: 6, hst: 0, label: 'GST+PST' },
  YT: { gst: 5, pst: 0, hst: 0, label: 'GST' },
};
// Each tax is worked on the pre-tax amount. pstOnLabour=false covers provinces/jobs where PST applies to materials only.
export function salesTax(province: string, materials: number, labour: number, pstOnLabour = false): Result {
  const t = PROVINCIAL_TAX_2026[province.toUpperCase()];
  if (!t) throw new Error(`Unknown province ${province}`);
  const base = materials + labour;
  const gst = (base * t.gst) / 100, hst = (base * t.hst) / 100;
  const pst = ((materials + (pstOnLabour ? labour : 0)) * t.pst) / 100;
  return { value: r2(gst + pst + hst), unit: 'CAD', detail: { gst: r2(gst), pst: r2(pst), hst: r2(hst), total: r2(base + gst + pst + hst) }, note: t.label };
}

// ---------- Shared estimate math ----------
export function lineTotal(qty: number, matUnit: number, hrsUnit: number, rate: number, markupPct: number): Result {
  const mat = qty * matUnit, lab = qty * hrsUnit * rate, cost = mat + lab, sell = cost * (1 + markupPct / 100);
  return { value: r2(sell), unit: 'CAD', detail: { material: r2(mat), labour: r2(lab), hours: r2(qty * hrsUnit), cost: r2(cost) } };
}
export function burdenedRate(wage: number, burdenPct: number, overheadPerHr = 0): Result {
  return { value: r2(wage * (1 + burdenPct / 100) + overheadPerHr), unit: 'CAD/h', detail: { wage, burdenPct, overheadPerHr } };
}
export function markupFromMargin(marginPct: number): Result {
  return { value: r2((marginPct / (100 - marginPct)) * 100), unit: '%', detail: { marginPct } };
}

// ---------- Electrical ----------
// Voltage drop: VD = k * L * I / A-equivalent, using resistance per km supplied by user (from code table / manufacturer).
export function voltageDrop(volts: number, amps: number, oneWayM: number, ohmsPerKm: number, phases: 1 | 3 = 1, limitPct = 3): Result {
  const k = phases === 3 ? Math.sqrt(3) : 2;
  const vd = (k * amps * oneWayM * ohmsPerKm) / 1000, pct = (vd / volts) * 100;
  return { value: r2(pct), unit: '%', detail: { volts_dropped: r2(vd), limitPct }, note: pct > limitPct ? 'Over limit: upsize conductor' : 'OK' };
}
export function amps(kw: number, volts: number, phases: 1 | 3 = 1, pf = 1): Result {
  const a = (kw * 1000) / (volts * pf * (phases === 3 ? Math.sqrt(3) : 1));
  return { value: r2(a), unit: 'A', detail: { kw, volts, pf } };
}
export function transformerKva(loadAmps: number, volts: number, phases: 1 | 3 = 3, sparePct = 25): Result {
  const kva = (loadAmps * volts * (phases === 3 ? Math.sqrt(3) : 1)) / 1000;
  return { value: r2(kva * (1 + sparePct / 100)), unit: 'kVA', detail: { load_kva: r2(kva), sparePct } };
}
export function conduitFill(cableAreasMm2: number[], conduitAreaMm2: number, maxFillPct = 40): Result {
  const used = cableAreasMm2.reduce((a, b) => a + b, 0), pct = (used / conduitAreaMm2) * 100;
  return { value: r2(pct), unit: '%', detail: { used_mm2: r2(used), maxFillPct }, note: pct > maxFillPct ? 'Over fill: larger conduit' : 'OK' };
}
// Dwelling basic load: watts for first and each additional area block are inputs (set to your adopted code values).
export function dwellingBasicLoad(areaM2: number, firstBlockM2: number, firstW: number, addBlockM2: number, addW: number, extrasW = 0, volts = 240): Result {
  const extraBlocks = Math.max(0, Math.ceil((areaM2 - firstBlockM2) / addBlockM2));
  const w = firstW + extraBlocks * addW + extrasW;
  return { value: r2(w / volts), unit: 'A', detail: { watts: w, extraBlocks } };
}

// ---------- HVAC ----------
export const btuToTons = (btuh: number): Result => ({ value: r2(btuh / 12000), unit: 'ton', detail: { btuh } });
export function sensibleCfm(btuh: number, deltaTF: number): Result {
  return { value: r2(btuh / (1.08 * deltaTF)), unit: 'CFM', detail: { btuh, deltaTF } };
}
export function ductVelocity(cfm: number, widthIn: number, heightIn?: number): Result {
  const areaFt2 = heightIn ? (widthIn * heightIn) / 144 : (Math.PI * (widthIn / 2) ** 2) / 144;
  return { value: r2(cfm / areaFt2), unit: 'FPM', detail: { areaFt2: r2(areaFt2) } };
}
// Rough heat loss: UA * ΔT for a quick check only. Final sizing must use CSA F280.
export function heatLossQuick(areaFt2: number, uValue: number, indoorF: number, designOutdoorF: number, infiltrationPct = 20): Result {
  const q = areaFt2 * uValue * (indoorF - designOutdoorF) * (1 + infiltrationPct / 100);
  return { value: r2(q), unit: 'BTU/h', detail: { tons: r2(q / 12000) }, note: 'Quick check only. Size equipment with a CSA F280 calculation.' };
}
export function refrigerantAdjust(extraLineFt: number, ozPerFt: number): Result {
  return { value: r2(extraLineFt * ozPerFt), unit: 'oz', detail: { extraLineFt, ozPerFt } };
}

// ---------- Plumbing ----------
export function fixtureUnits(items: { count: number; units: number }[]): Result {
  const t = items.reduce((a, i) => a + i.count * i.units, 0);
  return { value: t, unit: 'FU', detail: { fixtures: items.reduce((a, i) => a + i.count, 0) }, note: 'Use fixture unit values from your adopted plumbing code.' };
}
export function pipeVolume(innerDiaMm: number, lengthM: number): Result {
  const l = Math.PI * (innerDiaMm / 2000) ** 2 * lengthM * 1000;
  return { value: r2(l), unit: 'L', detail: { lengthM } };
}
export function slopeDrop(lengthM: number, slopePct: number): Result {
  return { value: r2(lengthM * slopePct * 10), unit: 'mm', detail: { lengthM, slopePct } };
}
export function tanklessFlow(btuh: number, riseF: number, efficiency = 0.95): Result {
  return { value: r2((btuh * efficiency) / (500 * riseF)), unit: 'GPM', detail: { riseF } };
}

// ---------- Carpentry ----------
export function studs(wallLengthM: number, spacingMm = 400, openings = 0, corners = 0): Result {
  const n = Math.ceil((wallLengthM * 1000) / spacingMm) + 1 + openings * 2 + corners * 2;
  return { value: n, unit: 'ea', detail: { plates_m: r2(wallLengthM * 3) } };
}
export function drywallSheets(areaM2: number, sheetM2 = 2.97, wastePct = 10): Result {
  return { value: Math.ceil((areaM2 * (1 + wastePct / 100)) / sheetM2), unit: 'sheets', detail: { areaM2 } };
}
export function roofSquares(footprintFt2: number, rise: number, run = 12, wastePct = 10): Result {
  const factor = Math.sqrt(rise * rise + run * run) / run, sq = (footprintFt2 * factor * (1 + wastePct / 100)) / 100;
  return { value: r2(sq), unit: 'squares', detail: { pitchFactor: r2(factor), bundles: Math.ceil(sq * 3) } };
}
export function joists(spanLengthM: number, spacingMm = 400): Result {
  return { value: Math.ceil((spanLengthM * 1000) / spacingMm) + 1, unit: 'ea', detail: { spacingMm } };
}
export function deckBoards(areaM2: number, boardWidthMm = 140, gapMm = 5, boardLengthM = 4.88, wastePct = 10): Result {
  const lm = (areaM2 / ((boardWidthMm + gapMm) / 1000)) * (1 + wastePct / 100);
  return { value: Math.ceil(lm / boardLengthM), unit: 'boards', detail: { linealM: r2(lm) } };
}

// ---------- General contractor ----------
export function concreteM3(lengthM: number, widthM: number, depthMm: number, wastePct = 5): Result {
  const v = lengthM * widthM * (depthMm / 1000) * (1 + wastePct / 100);
  return { value: r2(v), unit: 'm³', detail: { cubicYards: r2(v * 1.308) } };
}
export function paintLitres(areaM2: number, coats = 2, m2PerLitre = 10): Result {
  return { value: r2((areaM2 * coats) / m2PerLitre), unit: 'L', detail: { coats } };
}
export function holdback(contract: number, pct = 10): Result {
  return { value: r2((contract * pct) / 100), unit: 'CAD', detail: { payable: r2(contract * (1 - pct / 100)) } };
}
export function subMarkup(subTotals: number[], markupPct: number): Result {
  const s = subTotals.reduce((a, b) => a + b, 0);
  return { value: r2(s * (1 + markupPct / 100)), unit: 'CAD', detail: { subs: r2(s), markup: r2((s * markupPct) / 100) } };
}

// Registry for the estimate screen dropdown
export const CALCULATORS: Record<Trade, string[]> = {
  electrical: ['voltageDrop', 'amps', 'transformerKva', 'conduitFill', 'dwellingBasicLoad'],
  hvac: ['btuToTons', 'sensibleCfm', 'ductVelocity', 'heatLossQuick', 'refrigerantAdjust'],
  plumbing: ['fixtureUnits', 'pipeVolume', 'slopeDrop', 'tanklessFlow'],
  carpentry: ['studs', 'drywallSheets', 'roofSquares', 'joists', 'deckBoards'],
  general: ['concreteM3', 'paintLitres', 'holdback', 'subMarkup', 'burdenedRate', 'markupFromMargin'],
};
