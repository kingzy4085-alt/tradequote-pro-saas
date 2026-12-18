// Common starting entries for the generic module forms.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODULE_TEMPLATES, applyTemplate, templatesFor } from '@/lib/module-templates';
import { getModule } from '@/lib/modules';

describe('module templates', () => {
  it('only fill fields the form shows, with values the form accepts', () => {
    for (const [slug, list] of Object.entries(MODULE_TEMPLATES)) {
      const mod = getModule(slug);
      expect(mod, slug).toBeTruthy();
      expect(list.length, slug).toBeGreaterThan(0);
      const titles = new Set<string>();
      for (const t of list) {
        expect(t.title.length, `${slug}: ${t.title}`).toBeLessThanOrEqual(300);
        expect(titles.has(t.title), `${slug}: duplicate ${t.title}`).toBe(false);
        titles.add(t.title);
        expect((t.notes ?? '').length).toBeLessThanOrEqual(10_000);
        for (const [key, value] of Object.entries(t.values ?? {})) {
          const def = mod!.fields.find((f) => f.key === key);
          expect(def, `${slug}.${key}`).toBeTruthy();
          expect(def!.hidden || def!.computed || def!.legacy, `${slug}.${key} is not on the form`).toBeFalsy();
          expect(['text', 'select'], `${slug}.${key}`).toContain(def!.type);
          if (def!.type === 'select') expect(def!.options, `${slug}.${key}`).toContain(value);
        }
      }
    }
  });

  it('stock the field, safety and project modules', () => {
    for (const slug of ['safety-logs', 'inspections', 'punch-list', 'commissioning', 'cable-testing', 'quality-control', 'non-conformance', 'rfis', 'submittals']) {
      expect(templatesFor(slug).length, slug).toBeGreaterThanOrEqual(5);
    }
    expect(templatesFor('nope')).toEqual([]);
  });

  it('send serious injuries to the reporting deadline and keep pass values to the spec', () => {
    const medical = templatesFor('safety-logs').find((t) => t.values?.incident_type === 'Medical Aid')!;
    expect(medical.notes).toContain('WCB & Compliance');
    for (const t of templatesFor('cable-testing')) {
      if (/insulation/i.test(t.title)) expect(t.notes).toMatch(/spec/i);
    }
  });

  it('fill an empty form', () => {
    const t = templatesFor('safety-logs')[0];
    const out = applyTemplate({ title: '', notes: '', status: 'Open', incident_type: '', severity: '' }, t);
    expect(out).toMatchObject({ title: t.title, notes: t.notes, status: 'Open', incident_type: 'Near Miss', severity: 'High' });
  });

  it('never throw away what the user typed', () => {
    const [a] = templatesFor('punch-list');
    const typed = applyTemplate({ title: 'Cover plate, room 204', notes: 'Seen on the walk', priority: '' }, a);
    expect(typed.title).toBe('Cover plate, room 204');
    expect(typed.notes).toBe(`Seen on the walk\n${a.notes}`);
    expect(typed.priority).toBe('Normal');
  });

  it('swap one template for another', () => {
    const [a, b] = templatesFor('rfis');
    const first = applyTemplate({ title: '', notes: '' }, a);
    const second = applyTemplate(first, b, a);
    expect(second.title).toBe(b.title);
    expect(second.notes).toBe(b.notes);
  });

  it('show on new records only, and block saving with blanks left', () => {
    const src = readFileSync('components/module-page.tsx', 'utf8');
    expect(src).toContain('data-testid="module-template"');
    expect(src).toMatch(/!editingId && templates\.length > 0/);
    expect(src).toContain('Fill in or remove the blanks (__)');
  });
});
