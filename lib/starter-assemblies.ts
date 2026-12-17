// The set offered to a company with no assemblies yet: the electrical ones, plus a complete job for
// each of the other three trades, priced for the company's province from the same cost book as the calculators.
import { STARTER_ASSEMBLIES, type AssemblyInput } from '@/lib/assemblies';
import { getTemplate } from '@/components/marketing/job-templates';
import { buildQuote } from '@/components/marketing/quote-math';
import { getRegion } from '@/lib/costbook';

const JOBS: readonly [job: string, category: string][] = [
  ['water-heater', 'Plumbing'],
  ['furnace-replacement', 'HVAC'],
  ['heat-pump', 'HVAC'],
  ['basement-finish', 'General carpentry'],
];

export function starterAssemblies(province: string | null | undefined): AssemblyInput[] {
  const region = getRegion(province).code;
  const jobs = JOBS.map(([job, category]) => ({
    name: getTemplate(job).name,
    category,
    // Markup is left out: an assembly holds costs, and the estimate adds the markup
    lines: buildQuote({ templateId: job, region, markupPct: 0 }).estimateLines.map((l) => ({
      description: l.description,
      quantity: Number(l.quantity),
      unit: l.unit,
      material_unit_cost: Number(l.material_unit_cost),
      labour_hours_per_unit: Number(l.labour_hours_per_unit),
    })),
  }));
  return [...STARTER_ASSEMBLIES, ...jobs];
}
