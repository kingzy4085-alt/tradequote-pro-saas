// Scope Iron Pro is sold across Canada. The public copy says so, the SK and AB price columns are labelled
// as sample baseline reference prices, sign-up forms never guess a province, and cold outreach skips Quebec
// until there is French copy for it.
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/',
}));

import AboutPage from '@/app/about/page';
import ElectricalPage, { metadata as electricalMetadata } from '@/app/electrical/page';
import FreeCalculatorsPage from '@/app/free-calculators/page';
import OnboardingForm from '@/app/(setup)/onboarding/onboarding-form';
import PricingView from '@/app/pricing/pricing-view';
import WelcomePage from '@/app/welcome/page';
import FoundingForm from '@/components/marketing/founding-form';
import schedule from '@/outreach/warmup-schedule.json';
import { openProvinces } from '@/lib/outreach-schedule';
import { PROVINCE_CODES } from '@/lib/provinces';

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

describe('Canada-wide positioning', () => {
  it('no public page positions the product as Saskatchewan and Alberta first', () => {
    const pages = [WelcomePage, PricingView, AboutPage, FreeCalculatorsPage, ElectricalPage].map((Page) => html(createElement(Page as ComponentType)));
    for (const page of pages) {
      expect(page).not.toMatch(/starting in Saskatchewan|Saskatchewan (and|&amp;) Alberta (crews )?are where|Contractor in Saskatchewan or Alberta/i);
    }
    expect(pages[0]).toContain('Built for contractors across Canada');
  });

  it('the electrical page is Canada-wide and labels its SK/AB columns as sample prices', () => {
    expect(String(electricalMetadata.title)).toBe('Electrical estimating software for contractors across Canada');
    const page = html(createElement(ElectricalPage));
    expect(page).toContain('Price electrical work across Canada.');
    expect(page).toContain('two sample provinces');
    expect(page).toContain('Saskatchewan and Alberta baseline reference prices');
    expect(page).toContain('Does it work in my province?');
  });
});

describe('sign-up forms never guess a province', () => {
  it('onboarding starts on "Choose your province" and requires a choice', () => {
    const form = html(createElement(OnboardingForm, { email: 'sam@shop.ca', invitations: [] }));
    const select = form.match(/<select[^>]*id="province"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? '';
    expect(select).toContain('required');
    expect(select).toMatch(/<option value="" selected="">Choose your province<\/option>/);
    expect(select).not.toMatch(/<option value="[A-Z]{2}" selected=""/);
  });

  it('the founding form starts on "Choose your province" and requires a choice', () => {
    const form = html(createElement(FoundingForm));
    const select = form.match(/<select[^>]*id="fo-prov"[^>]*>[\s\S]*?<\/select>/)?.[0] ?? '';
    expect(select).toContain('required');
    expect(select).toMatch(/<option value="" selected="">Choose your province<\/option>/);
    expect(select).not.toMatch(/<option value="[A-Z]{2}" selected=""/);
  });
});

describe('cold outreach send hours', () => {
  it('covers every province and territory except Quebec', () => {
    expect(Object.keys(schedule.provinceTimezones).sort()).toEqual(PROVINCE_CODES.filter((c) => c !== 'QC').sort());
  });

  it('never opens Quebec, at any hour of a working week', () => {
    for (let h = 0; h < 24 * 7; h++) {
      expect(openProvinces(new Date(Date.UTC(2027, 0, 11, h)))).not.toContain('QC');
    }
  });
});
