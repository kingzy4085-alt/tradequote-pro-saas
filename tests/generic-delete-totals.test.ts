import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('generic module delete', () => {
  const page = read('components/module-page.tsx');

  it('uses an in-page confirm, never window.confirm (silently suppressed in some browsers)', () => {
    expect(page).not.toContain('window.confirm(');
    expect(page).toContain('confirmingDeleteId');
    expect(page).toContain('Yes, delete');
    expect(page).toContain('Keep it');
    expect(page).toContain('Deleting…');
  });

  it('surfaces delete failures on the row and success as a notice', () => {
    expect(page).toContain("setRowError({ id: row.id, message: json.error ?? 'Could not delete' })");
    expect(page).toContain('Deleted "${row.title}".');
  });
});

describe('module totals after a change', () => {
  const page = read('components/module-page.tsx');
  const tools = read('components/module-tools.tsx');

  it('summary hook exposes an awaitable reload with a refreshing state', () => {
    expect(tools).toContain('const reload = useCallback(async () => {');
    expect(tools).toContain('refreshing');
    expect(tools).toContain('Updating totals…');
  });

  it('workflow, save and delete await fresh totals before the success notice', () => {
    // takeStep, save, remove each await the summary reload
    expect(page.match(/await summary\.reload\(\)/g)).toHaveLength(2);
    expect(page).toContain('await Promise.all([load(), summary.reload()])');
    const step = page.slice(page.indexOf('async function takeStep'), page.indexOf('function openEdit'));
    expect(step.indexOf('await summary.reload()')).toBeLessThan(step.indexOf('setNotice'));
  });
});
