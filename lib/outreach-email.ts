// Cold email text comes from outreach/templates, so what is reviewed there is what goes out.
import { readFileSync } from 'node:fs';
import path from 'node:path';

export interface OutreachTemplate {
  subject: string;
  text: string;
  html: string;
}

export type OutreachValues = Record<'GREETING' | 'COMPANY_NAME' | 'BUSINESS_ADDRESS' | 'UNSUBSCRIBE_URL', string>;

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The files ship with the server through outputFileTracingIncludes in next.config.js. */
export function loadTemplate(name: 'step-1-intro' | 'step-2-followup'): OutreachTemplate {
  const read = (ext: string) => readFileSync(path.join(process.cwd(), 'outreach', 'templates', `${name}.${ext}`), 'utf8').replace(/\r\n/g, '\n');
  const [first, ...rest] = read('txt').split('\n');
  if (!first.startsWith('Subject: ')) throw new Error(`${name}.txt must start with "Subject: "`);
  const template = { subject: first.slice('Subject: '.length).trim(), text: rest.join('\n').trim(), html: read('html').trim() };
  // Canada's anti-spam law requires both in every message
  for (const body of [template.text, template.html]) {
    if (!body.includes('{{UNSUBSCRIBE_URL}}') || !body.includes('{{BUSINESS_ADDRESS}}')) throw new Error(`${name} is missing its unsubscribe link or mailing address`);
  }
  return template;
}

/** Fills the placeholders once, so lead details are never read as placeholders. An empty or unknown one throws. */
export function renderTemplate(template: OutreachTemplate, values: OutreachValues): OutreachTemplate {
  const fill = (body: string, format: (s: string) => string) =>
    body.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const value = Object.hasOwn(values, key) ? values[key as keyof OutreachValues].trim() : '';
      if (!value) throw new Error(`No value for {{${key}}}`);
      return format(value);
    });
  return { subject: fill(template.subject, (s) => s.replace(/\s+/g, ' ')), text: fill(template.text, (s) => s), html: fill(template.html, escapeHtml) };
}
