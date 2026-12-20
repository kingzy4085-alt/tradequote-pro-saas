// CSV files a spreadsheet or a bookkeeping program can open safely.
//
// RFC 4180: a cell holding a comma, a double quote or a line break goes in double quotes with its own
// quotes doubled, and every line ends in CRLF. Text that starts the way a formula does (= + - @ |, also
// after spaces or in their full-width forms, or a tab or line break) gets a leading apostrophe, so a
// client name someone typed can never run as a formula when the file is opened.

/** A figure the export worked out itself, written with a fixed number of decimals (money: 2). */
export interface CsvNumber {
  number: number;
  decimals: number;
}

/**
 * One cell. Text is what people typed and gets the formula guard. A number is a figure the export
 * worked out itself, so it is written as it is: a credit keeps its minus sign and stays a number.
 */
export type CsvValue = string | number | CsvNumber | null | undefined;

/** Money in CAD, to the cent, as a number a spreadsheet can add up: 1000.00, never "1,000.00" or "$1000". */
export const csvMoney = (value: number): CsvNumber => ({ number: value, decimals: 2 });

const FORMULA_START = /^\s*[=+\-@|＝＋－＠｜]|^[\t\r\n]/;

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text: string;
  if (typeof value === 'number') {
    text = Number.isFinite(value) ? String(value) : '';
  } else if (typeof value === 'object') {
    text = Number.isFinite(value.number) ? value.number.toFixed(value.decimals) : '';
  } else {
    text = String(value);
    if (FORMULA_START.test(text)) text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A whole file: the header, then one line a row. Starts with a byte order mark so Excel reads accented names properly. An empty export is the header alone, never a blank file. */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** A download name kept to safe characters, never hidden (leading dot), never empty, at most 120 characters with its extension kept. */
export function safeCsvFilename(filename: string): string {
  const safe = filename.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
  if (!safe || safe === '.csv') return 'export.csv';
  if (safe.length <= 120) return safe;
  const dot = safe.lastIndexOf('.');
  const ext = dot > 0 && safe.length - dot <= 10 ? safe.slice(dot) : '';
  return `${safe.slice(0, 120 - ext.length).replace(/[.-]+$/, '')}${ext}`;
}

/** Sends a file made by toCsv as a download. The name is the export's own, kept to safe characters. */
export function csvResponse(csv: string, filename: string, extraHeaders: Record<string, string> = {}): Response {
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeCsvFilename(filename)}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}
