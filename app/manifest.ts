import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    // A stable id keeps the installed app the same app even if start_url ever changes.
    id: '/',
    name: 'Scope Iron Pro',
    // Short enough to sit under a home-screen icon without being cut off.
    short_name: 'Scope Iron',
    description: 'Estimating, signed proposals, change orders, progress billing and job costing for Canadian electrical, plumbing, HVAC and general carpenter contractors',
    lang: 'en-CA',
    dir: 'ltr',
    categories: ['business', 'productivity'],
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'any',
    background_color: '#020617',
    theme_color: '#020617',
    icons: [
      { src: '/icons/icon-192.png?v=sip', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=sip', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=sip', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Real screens already shipped for the marketing pages; sizes are the files' own.
    screenshots: [
      { src: '/screens/estimate-phone.webp', sizes: '780x1620', type: 'image/webp', form_factor: 'narrow', label: 'A priced estimate on a phone' },
      { src: '/screens/timecards-phone.webp', sizes: '780x1140', type: 'image/webp', form_factor: 'narrow', label: 'Timecards on a phone' },
      { src: '/screens/estimate.webp', sizes: '1496x1265', type: 'image/webp', form_factor: 'wide', label: 'A priced estimate' },
      { src: '/screens/job-costing.webp', sizes: '1440x949', type: 'image/webp', form_factor: 'wide', label: 'Job costing' },
    ],
    // Long-press shortcuts. Both land on public pages, so they work signed out too;
    // nothing here promises offline work the app cannot do.
    shortcuts: [
      {
        name: 'Free trade calculators',
        short_name: 'Calculators',
        description: 'Free calculators for electrical, plumbing, HVAC and carpentry work',
        url: '/free-calculators',
        icons: [{ src: '/icons/icon-192.png?v=sip', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Pricing',
        short_name: 'Pricing',
        description: 'Scope Iron Pro pricing and the 7-day free trial',
        url: '/pricing',
        icons: [{ src: '/icons/icon-192.png?v=sip', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
