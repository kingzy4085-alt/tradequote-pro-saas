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

  it('the lockup can shrink instead of overflowing into the alerts bell', () => {
    const logo = readFileSync('components/brand-logo.tsx', 'utf8');
    const shell = readFileSync('components/app-shell.tsx', 'utf8');
    // Wordmark truncates inside a min-w-0 lockup at a phone-safe size
    expect(logo).toContain('max-w-full min-w-0');
    expect(logo).toContain('truncate whitespace-nowrap');
    expect(logo).toContain('text-[0.8rem]');
    // Sidebar: logo gets its own full-width row; bell sits beside the company pill
    expect(shell).toContain('flex min-h-[48px] min-w-0 items-center overflow-hidden');
    expect(shell).not.toContain('flex items-start justify-between gap-2 rounded-2xl');
    // Mobile: logo flexes/shrinks, bell + search never shrink
    expect(shell).toContain('min-w-0 flex-1 items-center overflow-hidden');
    expect(shell).toContain('flex shrink-0 items-center gap-2');
  });

  it('every letterhead document carries a faint, click-through watermark', () => {
    const html = renderToStaticMarkup(createElement(Letterhead, { company: { name: 'Alpha Electric' }, document: 'Invoice' }));
    expect(html).toContain('data-testid="document-watermark"');
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('aria-hidden');
    // Visible on screen and in print, not the old near-invisible 5.5%/7%
    expect(html).toContain('opacity-[0.14]');
    expect(html).toContain('print:opacity-[0.18]');
    expect(html).toContain('[print-color-adjust:exact]');
    expect(html).not.toContain('opacity-[0.055]');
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
