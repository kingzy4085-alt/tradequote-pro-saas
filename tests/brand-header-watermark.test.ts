// Kyle 2026-12-20: nicer app header with a logo, documents watermarked with the logo.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandLogo, ScopeIronMark } from '@/components/brand-logo';
import { DocumentWatermark, Letterhead, PoweredBy } from '@/lib/print';

describe('brand logo, app header, document watermark', () => {
  it('the shared mark and wordmark render as one lockup', () => {
    const html = renderToStaticMarkup(createElement(BrandLogo, { tagline: true }));
    expect(html).toContain('Scope Iron');
    expect(html).toContain('Pro');
    expect(html).toContain('Contractor ops');
    expect(renderToStaticMarkup(createElement(ScopeIronMark))).toContain('Scope Iron Pro logo');
  });

  it('the app shell header and sidebar use the logo, not bare text', () => {
    const shell = readFileSync('components/app-shell.tsx', 'utf8');
    expect(shell).toContain("from '@/components/brand-logo'");
    expect(shell.match(/<BrandLogo/g)?.length).toBeGreaterThanOrEqual(2);
    expect(readFileSync('components/marketing/site-header.tsx', 'utf8')).toContain('<BrandLogo');
  });

  it('every letterhead document carries a faint, click-through watermark', () => {
    const html = renderToStaticMarkup(createElement(Letterhead, { company: { name: 'Alpha Electric' }, document: 'Invoice' }));
    expect(html).toContain('data-testid="document-watermark"');
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('aria-hidden');
    expect(html).toContain('print:opacity-');
    // No company logo uploaded: the Scope Iron mark is the watermark
    expect(html).toContain('Scope Iron Pro logo');
  });

  it("the company's own uploaded logo becomes the watermark when there is one", () => {
    const html = renderToStaticMarkup(
      createElement(DocumentWatermark, { company: { name: 'Alpha Electric', logo_url: 'https://example.test/logo.png' } }),
    );
    expect(html).toContain('https://example.test/logo.png');
    expect(html).not.toContain('Scope Iron Pro logo');
  });

  it('the powered-by credit carries the mark', () => {
    const html = renderToStaticMarkup(createElement(PoweredBy));
    expect(html).toContain('Powered by Scope Iron Pro');
    expect(html).toContain('Scope Iron Pro logo');
  });
});
