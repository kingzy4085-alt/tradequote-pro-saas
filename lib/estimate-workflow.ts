import type { EstimateLine } from './estimate-math';

export interface CanonicalEstimateLine {
  position: number;
  item_type: 'material' | 'labour';
  description: string;
  unit: string;
  quantity: number;
  unit_cost: number;
  markup: number;
  total: number;
  group_label: null;
  is_optional: false;
  material_id: null;
}

export interface StoredEstimateLine {
  position: number;
  item_type: string;
  description: string;
  unit: string | null;
  quantity: number | string;
  unit_cost: number | string;
  markup: number | string | null;
}

const numeric = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Split the editor's combined material/labour line into the production line model. */
export function toCanonicalEstimateLines(items: EstimateLine[], labourRate: unknown, markup: unknown): CanonicalEstimateLine[] {
  const rate = numeric(labourRate);
  const markupPct = numeric(markup);
  const rows: CanonicalEstimateLine[] = [];

  items.forEach((item, index) => {
    const quantity = numeric(item.quantity);
    const materialCost = numeric(item.material_unit_cost);
    const hours = numeric(item.labour_hours_per_unit);
    const description = item.description.trim();
    const position = index + 1;
    const base = {
      position,
      description,
      markup: markupPct,
      group_label: null,
      is_optional: false,
      material_id: null,
    } as const;

    if (materialCost > 0 || hours <= 0) {
      rows.push({
        ...base,
        item_type: 'material',
        unit: item.unit.trim() || 'ea',
        quantity,
        unit_cost: materialCost,
        total: cents(quantity * materialCost * (1 + markupPct / 100)),
      });
    }

    if (hours > 0) {
      const labourQuantity = quantity * hours;
      rows.push({
        ...base,
        item_type: 'labour',
        unit: 'hr',
        quantity: labourQuantity,
        unit_cost: rate,
        total: cents(labourQuantity * rate * (1 + markupPct / 100)),
      });
    }
  });

  return rows;
}

/** Recombine material/labour rows that share a position for the existing estimate editor. */
export function fromCanonicalEstimateLines(rows: StoredEstimateLine[]): { items: EstimateLine[]; labourRate: number; markup: number } {
  const groups = new Map<number, StoredEstimateLine[]>();
  for (const row of rows) {
    const group = groups.get(row.position) ?? [];
    group.push(row);
    groups.set(row.position, group);
  }

  let labourRate = 0;
  let markup: number | undefined;
  const items = [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, group]) => {
      const material = group.find((row) => row.item_type !== 'labour');
      const labour = group.find((row) => row.item_type === 'labour');
      const quantity = numeric(material?.quantity ?? 1);
      if (labour) labourRate = numeric(labour.unit_cost);
      const lineMarkup = numeric((material ?? labour)?.markup);
      markup ??= lineMarkup;

      return {
        description: material?.description ?? labour?.description ?? '',
        quantity,
        unit: material?.unit || 'ea',
        material_unit_cost: numeric(material?.unit_cost),
        labour_hours_per_unit: labour ? numeric(labour.quantity) / (quantity || 1) : 0,
      };
    });

  return { items, labourRate, markup: markup ?? 0 };
}

export function estimateStatusLabel(status: unknown): string {
  switch (String(status ?? '').toLowerCase()) {
    case 'draft':
      return 'Draft';
    case 'sent':
      return 'Submitted';
    case 'converted':
      return 'Won';
    default:
      return String(status ?? '');
  }
}
