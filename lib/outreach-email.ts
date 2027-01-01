// Cold email text comes from outreach/templates, so what is reviewed there is what goes out.
import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface OutreachTemplate {
  subject: string;
  /** Optional second subject line for the A/B split. Absent means both variants use `subject`. */
  subjectB?: string;
  text: string;
  html: string;
}

export type OutreachValues = Record<'GREETING' | 'COMPANY_NAME' | 'BUSINESS_ADDRESS' | 'UNSUBSCRIBE_URL' | 'CTA_URL' | 'JOB' | 'PRICE', string>;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The files ship with the server through outputFileTracingIncludes in next.config.js. */
export function loadTemplate(name: string): OutreachTemplate {
  if (!/^step-[123]-[a-z]+$/.test(name)) throw new Error(`Unknown outreach template: ${name}`);
  const read = (ext: string) => readFileSync(path.join(process.cwd(), 'outreach', 'templates', `${name}.${ext}`), 'utf8').replace(/\r\n/g, '\n');
  const lines = read('txt').split('\n');
  const [first, second] = lines;
  if (!first.startsWith('Subject: ')) throw new Error(`${name}.txt must start with "Subject: "`);
  const hasB = second?.startsWith('Subject-B: ');
  const template: OutreachTemplate = {
    subject: first.slice('Subject: '.length).trim(),
    ...(hasB ? { subjectB: second.slice('Subject-B: '.length).trim() } : {}),
    text: lines.slice(hasB ? 2 : 1).join('\n').trim(),
    html: read('html').trim(),
  };
  // Canada's anti-spam law requires both in every message
  for (const body of [template.text, template.html]) {
    if (!body.includes('{{UNSUBSCRIBE_URL}}') || !body.includes('{{BUSINESS_ADDRESS}}')) throw new Error(`${name} is missing its unsubscribe link or mailing address`);
  }
  return template;
}

/**
 * Tells which of the template's subjects a sent subject line was, whatever company name it carried. Null for a
 * subject the template no longer has, or one that fits both.
 */
export function subjectMatcher(template: Pick<OutreachTemplate, 'subject' | 'subjectB'>): (subject: string) => 'a' | 'b' | null {
  const pattern = (subject: string) => new RegExp(`^${subject.split(/\{\{\w+\}\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`);
  const a = pattern(template.subject);
  const b = template.subjectB ? pattern(template.subjectB) : null;
  return (subject) => {
    const [isA, isB] = [a.test(subject), b?.test(subject) ?? false];
    return isA === isB ? null : isA ? 'a' : 'b';
  };
}

/** Fills the placeholders once, so lead details are never read as placeholders. An empty or unknown one throws. */
export function renderTemplate(template: OutreachTemplate, values: OutreachValues, variant: 'a' | 'b' = 'a'): OutreachTemplate {
  const fill = (body: string, format: (s: string) => string) =>
    body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const value = Object.hasOwn(values, key) ? values[key as keyof OutreachValues].trim() : '';
      if (!value) throw new Error(`No value for {{${key}}}`);
      return format(value);
    });
  const subject = variant === 'b' && template.subjectB ? template.subjectB : template.subject;
  return { subject: fill(subject, (s) => s.replace(/\s+/g, ' ')), text: fill(template.text, (s) => s), html: fill(template.html, escapeHtml) };
}
