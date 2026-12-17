import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Scope Iron Pro',
    short_name: 'Scope Iron Pro',
    description: 'Estimating, proposals, timecards, safety, billing and job costing for Canadian electrical contractors',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#020617',
    theme_color: '#020617',
    icons: [
      { src: '/icons/icon-192.png?v=sip', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=sip', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png?v=sip', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
