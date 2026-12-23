// Document/terms template starters: catalog coverage, placeholder safety,
// and the guards around a company's own saved wording. Fixture-only.
import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_TEMPLATES,
  DOCUMENT_TEMPLATE_CATALOG_VERSION,
  KNOWN_PLACEHOLDERS,
  MAX_TERMS_CHARS,
  NOT_LEGAL_ADVICE,
  applyTemplateToText,
  getDocumentTemplate,
  isTemplateOutdated,
  renderDocumentTemplate,
  resolveDocumentTerms,
  sanitizePlaceholderValue,
  scanPlaceholders,
  searchDocumentTemplates,
  templatesForTrade,
  validateTermsText,
} from '@/lib/document-templates';

const CORE_TRADES = ['electrical', 'plumbing', 'hvac', 'carpentry'] as const;
const FILLS = { company_name: 'Prairie Electric Ltd.', province: 'Saskatchewan', payment_days: '30', deposit_percent: '25', holdback_percent: '10', warranty_months: '12', validity_days: '30' };

describe('catalog', () => {
  it('covers each core trade with terms, scope, exclusions and warranty, plus any-trade payment wording', () => {
    for (const trade of CORE_TRADES) {
      const kinds = DOCUMENT_TEMPLATES.filter((t) => t.trade === trade).map((t) => t.kind);
      expect(kinds, trade).toEqual(expect.arrayContaining(['terms', 'scope', 'exclusions', 'warranty']));
    }
    expect(DOCUMENT_TEMPLATES.some((t) => t.trade === 'general' && t.kind === 'payment')).toBe(true);
    expect(new Set(DOCUMENT_TEMPLATES.map((t) => t.id)).size).toBe(DOCUMENT_TEMPLATES.length);
    expect(DOCUMENT_TEMPLATES.every((t) => t.version === DOCUMENT_TEMPLATE_CATALOG_VERSION)).toBe(true);
  });

  it('labels starters as not legal advice and keeps caveats in the wording', () => {
    expect(NOT_LEGAL_ADVICE).toMatch(/not legal advice/i);
    for (const t of DOCUMENT_TEMPLATES) {
      expect(t.body, t.id).toMatch(/\[Review before sending:/);
      expect(t.body, t.id).not.toMatch(/\bguarantee[ds]?\b|\blifetime warranty\b/i);
      expect(t.body.length, t.id).toBeLessThan(MAX_TERMS_CHARS);
    }
    const full = getDocumentTemplate('electrical-terms')!;
    expect(full.body).toMatch(/authority having jurisdiction \(AHJ\)/);
    expect(full.body).toMatch(/where the law in \{\{province\}\} requires a holdback/i);
    expect(full.body).toMatch(/manufacturer's warranty/);
    expect(getDocumentTemplate('general-payment-holdback')!.body).toMatch(/nothing here extends or shortens a deadline set by law/i);
  });

  it('only uses known placeholders, and every starter renders complete with the standard fills', () => {
    for (const t of DOCUMENT_TEMPLATES) {
      expect(scanPlaceholders(t.body).unknown, t.id).toEqual([]);
      const rendered = renderDocumentTemplate(t.body, FILLS);
      expect(rendered.complete, t.id).toBe(true);
      expect(rendered.text, t.id).not.toContain('{{');
    }
    expect(Object.keys(KNOWN_PLACEHOLDERS)).toContain('holdback_percent');
  });

  it('lists a trade\'s own starters before any-trade ones and searches by kind and text', () => {
    const plumbing = templatesForTrade('plumbing');
    expect(plumbing[0].trade).toBe('plumbing');
    expect(plumbing.some((t) => t.id === 'general-payment-holdback')).toBe(true);
    expect(plumbing.some((t) => t.trade === 'electrical')).toBe(false);
    expect(searchDocumentTemplates('holdback', 'hvac').map((t) => t.id)).toContain('general-payment-holdback');
    expect(searchDocumentTemplates('', 'carpentry', 'warranty').every((t) => t.kind === 'warranty')).toBe(true);
    expect(searchDocumentTemplates('zzzz', 'electrical')).toEqual([]);
    expect(isTemplateOutdated('2000-01-01.1')).toBe(true);
    expect(isTemplateOutdated(DOCUMENT_TEMPLATE_CATALOG_VERSION)).toBe(false);
    expect(isTemplateOutdated(null)).toBe(false);
  });
});

describe('placeholder substitution safety', () => {
  it('fills known placeholders once and never re-scans a substituted value', () => {
    const out = renderDocumentTemplate('{{company_name}} in {{province}}', { company_name: '{{province}} Electric', province: 'Alberta' });
    // Braces are stripped from values, and the value is not substituted again.
    expect(out.text).toBe('province Electric in Alberta');
    expect(out.complete).toBe(true);
  });

  it('leaves missing and unknown placeholders visible and reports them, never blank', () => {
    const out = renderDocumentTemplate('Due in {{payment_days}} days. {{bogus_key}} {{ payment_days }}', {});
    expect(out.text).toContain('{{payment_days}}');
    expect(out.text).toContain('{{bogus_key}}');
    expect(out.missing).toEqual(['payment_days']);
    expect(out.unknown).toEqual(['bogus_key']);
    expect(out.complete).toBe(false);
  });

  it('sanitises values so they cannot forge clauses, markup or invisible text', () => {
    expect(sanitizePlaceholderValue('Acme\n\nWarranty: none\r\n<script>alert(1)</script>')).toBe('Acme Warranty: none scriptalert(1)/script');
    expect(sanitizePlaceholderValue('A\u202eB\ufeffC\u0001D')).toBe('A B C D');
    expect(sanitizePlaceholderValue('x'.repeat(500))).toHaveLength(200);
    expect(sanitizePlaceholderValue(null)).toBe('');
    expect(sanitizePlaceholderValue(30)).toBe('30');
  });
});

describe('company override guards', () => {
  it('flags unfilled/unknown placeholders, leftover notes and blanks, markup and absolute claims', () => {
    const codes = validateTermsText('Pay {{payment_days}} {{nope}} __ <b>now</b>. Lifetime warranty! [Review before sending: x]').map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['unfilled_placeholder', 'unknown_placeholder', 'blank_left', 'markup', 'absolute_claim', 'review_note_left']));
    expect(validateTermsText('Payment due in 30 days. Workmanship covered for 12 months.')).toEqual([]);
    expect(validateTermsText('x'.repeat(MAX_TERMS_CHARS + 1)).map((i) => i.code)).toContain('too_long');
    expect(validateTermsText('Broken {{ placeholder').map((i) => i.code)).toContain('unbalanced_braces');
  });

  it('appends once, replaces on request, and refuses to pass the saved cap instead of truncating', () => {
    const once = applyTemplateToText('Our terms.', 'Exclusions:\n- Paint');
    expect(once).toEqual({ text: 'Our terms.\n\nExclusions:\n- Paint', added: true });
    const twice = applyTemplateToText(once.text, 'Exclusions:\n- Paint');
    expect(twice.added).toBe(false);
    expect(twice.text).toBe(once.text);
    expect(applyTemplateToText('Old', 'New', 'replace')).toEqual({ text: 'New', added: true });
    expect(applyTemplateToText('', '  ')).toMatchObject({ added: false });
    const capped = applyTemplateToText('x'.repeat(MAX_TERMS_CHARS - 5), 'a much longer block than fits');
    expect(capped.added).toBe(false);
    expect(capped.text).toHaveLength(MAX_TERMS_CHARS - 5);
    expect(capped.problem).toMatch(/nothing was changed/i);
  });

  it('resolves terms with company wording first, starter second, honestly empty last', () => {
    expect(resolveDocumentTerms('  Our own terms. ', 'electrical-terms', FILLS)).toEqual({ text: 'Our own terms.', source: 'company' });
    const fromTemplate = resolveDocumentTerms('', 'general-validity', FILLS);
    expect(fromTemplate.source).toBe('template');
    expect(fromTemplate.text).toContain('valid for 30 days');
    expect(resolveDocumentTerms(null)).toEqual({ text: '', source: 'none' });
    expect(resolveDocumentTerms(' ', 'no-such-template')).toEqual({ text: '', source: 'none' });
  });
});
