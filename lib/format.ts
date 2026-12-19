import type { FieldType } from './modules';

const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const num = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 });

export function formatMoney(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? cad.format(n) : '—';
}

export function formatValue(type: FieldType, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  switch (type) {
    case 'money':
      return formatMoney(value);
    case 'number':
      return Number.isFinite(Number(value)) ? num.format(Number(value)) : String(value);
    case 'boolean':
      return value ? 'Yes' : 'No';
    case 'date': {
      // Dates are stored as YYYY-MM-DD, or as a timestamp at midnight in older tables; format without shifting time zones
      const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
      return y && m && d ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-CA', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }) : String(value);
    }
    case 'datetime': {
      const when = new Date(String(value));
      return Number.isNaN(when.getTime()) ? String(value) : when.toLocaleString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    }
    default:
      return String(value);
  }
}
