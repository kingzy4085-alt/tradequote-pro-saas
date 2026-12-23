// Lane M: mobile / PWA / accessibility / performance guards.
// File-level checks for the shared pieces only: manifest, service worker,
// global CSS utilities, and the shared UI primitives. Nothing here touches
// the database, and no page of another lane is redesigned by these rules.
import { existsSync, readFileSync, statSync } from 'fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import manifest from '@/app/manifest';
import { Button, ButtonLink, Input, StatCard } from '@/components/ui';

const read = (p: string) => readFileSync(p, 'utf8');

// WCAG 2.x relative-luminance contrast, so the numbers below are computed,
// not copied from a palette page.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const SLATE_950 = '#020617';
const SLATE_900 = '#0f172a';
const SLATE_400 = '#94a3b8';
const SLATE_500 = '#64748b';

describe('PWA manifest', () => {
  const m = manifest();

  it('names the app for the four core trades in Canadian English', () => {
    expect(m.name).toBe('Scope Iron Pro');
    expect(m.short_name!.length).toBeLessThanOrEqual(12);
    expect(m.lang).toBe('en-CA');
    expect(m.dir).toBe('ltr');
    for (const trade of ['electrical', 'plumbing', 'HVAC', 'general carpenter']) {
      expect(m.description).toContain(trade);
    }
    expect(m.categories).toContain('business');
  });

  it('has a stable id and an installable display mode', () => {
    expect(m.id).toBe('/');
    expect(m.start_url).toBe('/');
    expect(m.scope).toBe('/');
    expect(m.display).toBe('standalone');
    expect(m.theme_color).toBe(SLATE_950);
    expect(m.background_color).toBe(SLATE_950);
  });

  it('points at icon files that exist, at the sizes it claims', () => {
    const purposes = m.icons!.map((i) => i.purpose);
    expect(purposes).toContain('any');
    expect(purposes).toContain('maskable');
    for (const icon of m.icons!) {
      const path = `public${icon.src.split('?')[0]}`;
      expect(existsSync(path), path).toBe(true);
      const [w, h] = icon.sizes!.split('x').map(Number);
      expect(w).toBe(h);
      expect(w).toBeGreaterThanOrEqual(192);
      // PNG IHDR width/height, bytes 16-24
      const png = readFileSync(path);
      expect(png.readUInt32BE(16)).toBe(w);
      expect(png.readUInt32BE(20)).toBe(h);
    }
  });

  it('screenshots and shortcuts are real files and public pages', () => {
    for (const shot of m.screenshots ?? []) {
      const path = `public${shot.src}`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(0);
      expect(shot.sizes).toMatch(/^\d+x\d+$/);
      expect(shot.label).toBeTruthy();
    }
    expect((m.screenshots ?? []).some((s) => s.form_factor === 'narrow')).toBe(true);
    for (const shortcut of m.shortcuts ?? []) {
      // Public pages only: a shortcut must work signed out, and must not
      // promise offline work the app cannot do.
      expect(['/free-calculators', '/pricing']).toContain(shortcut.url);
      expect(shortcut.description?.toLowerCase()).not.toContain('offline');
    }
  });
});

describe('offline honesty', () => {
  const sw = read('public/sw.js');

  it('caches nothing and only answers navigations', () => {
    expect(sw).not.toContain('caches.open');
    expect(sw).not.toContain('cache.put');
    expect(sw).toContain("event.request.mode !== 'navigate'");
  });

  it('says plainly that nothing was saved or queued', () => {
    expect(sw).toContain('Nothing was saved or queued while offline');
    expect(sw).toContain('it did not reach the server');
    expect(sw.toLowerCase()).not.toContain('will sync');
    expect(sw.toLowerCase()).not.toContain('saved locally');
  });

  it('offline page is labelled, readable and retryable at glove size', () => {
    expect(sw).toContain('lang="en-CA"');
    expect(sw).toContain('min-height:48px');
    expect(sw).toContain('location.reload()');
    expect(sw).toContain(':focus-visible');
    // Body copy on the offline page clears AA on the app background.
    expect(contrast('#cbd5e1', SLATE_950)).toBeGreaterThanOrEqual(4.5);
  });

  it('registers only in production and never from a stale HTTP cache', () => {
    const register = read('app/register-sw.tsx');
    expect(register).toContain("process.env.NODE_ENV !== 'production'");
    expect(register).toContain("updateViaCache: 'none'");
    expect(register).toContain("scope: '/'");
  });
});

describe('global accessibility CSS', () => {
  const css = read('app/globals.css');

  it('keeps a visible focus ring and reduced-motion support', () => {
    expect(css).toContain(':focus-visible');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('forced-colors: active');
    expect(css).toContain('Highlight');
  });

  it('gives controls 48px targets without stretching checkboxes and radios', () => {
    expect(css).toContain('min-height: 48px');
    // The blanket input rule used to stretch a 16px checkbox to 48px tall.
    expect(css).toContain('input:not([type="checkbox"]):not([type="radio"])');
    expect(css).toContain('input[type="checkbox"], input[type="radio"]');
    expect(css).toContain('min-height: 24px');
  });

  it('stops iOS zooming on focus by keeping field text at 16px on phones', () => {
    expect(css).toContain('font-size: max(16px, 1em)');
  });

  it('lifts muted greys when the OS asks for more contrast', () => {
    // The reason: slate-500 body text fails AA on both app surfaces,
    // slate-400 (the shared primitives' muted colour) passes on both.
    expect(contrast(SLATE_500, SLATE_950)).toBeLessThan(4.5);
    expect(contrast(SLATE_500, SLATE_900)).toBeLessThan(4.5);
    expect(contrast(SLATE_400, SLATE_950)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(SLATE_400, SLATE_900)).toBeGreaterThanOrEqual(4.5);
    expect(css).toContain('prefers-contrast: more');
    expect(css).toContain('.text-slate-500, .text-slate-600');
  });

  it('ships table-scroll and skip-link utilities other pages can adopt', () => {
    expect(css).toContain('.si-table-scroll');
    expect(css).toContain('overscroll-behavior-x: contain');
    expect(css).toContain('.si-skip-link:focus-visible');
    expect(css).toContain('img, video { max-width: 100%; height: auto; }');
  });
});

describe('shared UI primitives', () => {
  it('buttons and button-links carry 48px targets and a focus ring', () => {
    const button = renderToStaticMarkup(createElement(Button, null, 'Save'));
    const link = renderToStaticMarkup(createElement(ButtonLink, { href: '/pricing' }, 'Pricing'));
    for (const html of [button, link]) {
      expect(html).toContain('min-h-[48px]');
      expect(html).toContain('min-w-[48px]');
      expect(html).toContain('focus-visible:outline-amber-500');
    }
  });

  it('inputs carry a 48px target and an AA placeholder colour', () => {
    const html = renderToStaticMarkup(createElement(Input, { placeholder: 'Company name' }));
    expect(html).toContain('min-h-[48px]');
    expect(html).toContain('placeholder-slate-400');
    expect(html).not.toContain('placeholder-slate-500');
  });

  it('stat meter never renders outside 0-100%', () => {
    const over = renderToStaticMarkup(createElement(StatCard, { label: 'Used', value: '9', meter: 140 }));
    const under = renderToStaticMarkup(createElement(StatCard, { label: 'Used', value: '0', meter: -5 }));
    expect(over).toContain('width:100%');
    expect(under).toContain('width:0%');
  });
});

describe('performance guards', () => {
  it('the alerts panel loads on first open, not with every page', () => {
    const bell = read('components/alerts-bell.tsx');
    expect(bell).toContain("dynamic(() => import('@/components/alerts-panel')");
    expect(bell).not.toContain("import AlertsPanel from '@/components/alerts-panel'");
    expect(bell).toContain('role="status"');
  });
});
