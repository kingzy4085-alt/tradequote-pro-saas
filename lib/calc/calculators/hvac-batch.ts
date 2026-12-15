import { compact, core, fmt, numField, readFields, selField, values } from '../common';
import type { CalcField, CalcInput, CalcResult, Calculator } from '../types';

const refs = ['Estimating takeoff only; verify equipment selection, manufacturer data and adopted mechanical requirements.'];
const qtyFields: CalcField[] = [numField('qty', 'Quantity', 'ea', 1, 1, 100, 1)];

function simple(id: string, name: string, code: string, keywords: string[]): Calculator {
  return { id, name, trade: 'hvac', category: 'Mechanical takeoff', summary: name + ' equipment and material takeoff for estimating.', fields: qtyFields, keywords,
    run(input: CalcInput): CalcResult { const warnings: string[] = []; const p = readFields(input, qtyFields, warnings); const qty = Math.ceil(p.n('qty')); const takeoff = compact([core(code, qty)]); warnings.push('Confirm compatibility, controls, electrical, drainage and commissioning scope as applicable.'); return { summary: [{ label: 'Quantity', value: String(qty), emphasis: true }], values: values({ qty }), takeoff, warnings, references: refs }; } };
}

const equipmentFields: CalcField[] = [selField('tons', 'Nominal size', '2', [['2', '2 ton'], ['3', '3 ton']]), numField('qty', 'Systems', 'ea', 1, 1, 20, 1)];
function equipment(id: string, name: string, prefix: "AC" | "HP", keywords: string[]): Calculator {
  return { id, name, trade: 'hvac', category: 'Mechanical takeoff', summary: name + ' equipment and control takeoff for estimating.', fields: equipmentFields, keywords,
    run(input: CalcInput): CalcResult { const warnings: string[] = []; const p = readFields(input, equipmentFields, warnings); const qty = Math.ceil(p.n('qty')); const tons = p.s('tons');
      const takeoff = compact([core(prefix + '-' + tons + 'T', qty), core('THERMOSTAT', qty)]); warnings.push('Verify matched equipment, electrical supply, piping, controls and commissioning.');
      return { summary: [{ label: 'System', value: tons + ' ton x ' + qty, emphasis: true }], values: values({ qty, tons: Number(tons) }), takeoff, warnings, references: refs };
    } };
}

export const acReplacement = equipment('ac-replacement', 'Central AC replacement', 'AC', ['air conditioner', 'ac', 'cooling', 'replacement']);
export const heatPumpReplacement = equipment('heat-pump-replacement', 'Cold-climate heat-pump replacement', 'HP', ['heat pump', 'cold climate', 'heating', 'cooling']);
export const miniSplitInstallation = simple('mini-split-installation', 'Mini-split installation', 'MINISPLIT-12K', ['mini split', 'ductless', 'heat pump']);
export const registerTakeoff = simple('register-takeoff', 'Supply-register takeoff', 'REGISTER', ['register', 'grille', 'air distribution']);
export const bathFanInstallation = simple('bath-fan-installation', 'Bathroom exhaust-fan installation', 'BATH-FAN', ['bath fan', 'exhaust', 'ventilation']);
export const hrvInstallation = simple('hrv-installation', 'HRV installation', 'HRV', ['hrv', 'ventilation', 'heat recovery']);
export const thermostatReplacement = simple('thermostat-replacement', 'Smart thermostat replacement', 'THERMOSTAT', ['thermostat', 'controls', 'smart thermostat']);
const ductFields: CalcField[] = [numField('duct6', '6 in duct length', 'ft', 40, 0, 5000, 1), numField('duct7', '7 in duct length', 'ft', 20, 0, 5000, 1)];
export const roundDuctTakeoff: Calculator = { id: 'round-duct-takeoff', name: 'Round duct takeoff', trade: 'hvac', category: 'Mechanical takeoff', summary: 'Round duct quantity takeoff for estimating.', fields: ductFields, keywords: ['duct', 'sheet metal', 'takeoff', 'round duct'], run(input: CalcInput): CalcResult { const warnings: string[] = []; const p = readFields(input, ductFields, warnings); const duct6 = p.n('duct6'); const duct7 = p.n('duct7'); const takeoff = compact([core('DUCT-6IN', duct6), core('DUCT-7IN', duct7)]); warnings.push('Add fittings, transitions, dampers, sealant and insulation required by the actual layout.'); return { summary: [{ label: 'Round duct', value: fmt(duct6 + duct7, 0) + ' ft total', emphasis: true }], values: values({ duct_6_ft: duct6, duct_7_ft: duct7 }), takeoff, warnings, references: refs }; } };
const lineFields: CalcField[] = [numField('runs', '25 ft line-set runs', 'ea', 1, 1, 100, 1)];
export const refrigerantLineset: Calculator = { id: 'refrigerant-lineset', name: 'Refrigerant line-set takeoff', trade: 'hvac', category: 'Mechanical takeoff', summary: 'Refrigerant line-set quantity takeoff for estimating.', fields: lineFields, keywords: ['refrigerant', 'line set', 'piping', 'heat pump', 'air conditioner'], run(input: CalcInput): CalcResult { const warnings: string[] = []; const p = readFields(input, lineFields, warnings); const runs = Math.ceil(p.n('runs')); const takeoff = compact([core('LINESET-25FT', runs)]); warnings.push('Verify pipe sizes, equivalent length, insulation and manufacturer charge adjustment.'); return { summary: [{ label: 'Line-set length', value: String(runs * 25) + ' ft', emphasis: true }], values: values({ runs, total_ft: runs * 25 }), takeoff, warnings, references: refs }; } };
