// ScopeIron service worker: makes the app installable and shows an
// offline notice. Data always comes from the network, never a stale cache,
// and nothing is queued: a save that cannot reach the server did not happen.
const OFFLINE_HTML = `<!doctype html><html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>You're offline - Scope Iron Pro</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#020617;color:#f1f5f9;font-family:system-ui,sans-serif;text-align:center;padding:32px;box-sizing:border-box}
main{max-width:28rem}h1{font-size:30px;margin:0 0 12px}p{color:#cbd5e1;line-height:1.55;margin:0 0 24px}
button{min-height:48px;min-width:48px;padding:12px 24px;border:0;border-radius:12px;background:#f59e0b;color:#020617;font-size:16px;font-weight:700;cursor:pointer}
button:focus-visible{outline:3px solid #fbbf24;outline-offset:3px}
</style></head>
<body><main><h1>You're offline</h1>
<p>Scope Iron Pro needs a connection to the server, so this page did not load. Nothing was saved or queued while offline. If you were saving something, it did not reach the server: reconnect, go back, check it, then save again.</p>
<button type="button" onclick="location.reload()">Try again</button></main></body></html>`;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(OFFLINE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } } })
    )
  );
});
