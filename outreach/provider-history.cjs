// Everyone the email providers have a record of sending to. Read-only: these calls only list past sends.
// Used to rebuild the hand tracker, because the desktop sender sent through Resend, then Brevo.

const DAY_MS = 86_400_000;

/** The Brevo key, whether it is stored plain or wrapped in base64 JSON. */
function brevoKey(raw) {
  const value = String(raw || '').trim();
  if (value.startsWith('xkeysib-')) return value;
  try {
    const found = Buffer.from(value, 'base64').toString('utf8').match(/xkeysib-[A-Za-z0-9-]+/);
    if (found) return found[0];
  } catch {}
  return null;
}

async function getJson(fetchImpl, url, headers) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) });
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 2000 * (attempt + 1))); continue; }
    if (!res.ok) throw new Error(`${new URL(url).hostname} answered HTTP ${res.status}`);
    return res.json();
  }
  throw new Error(`${new URL(url).hostname} kept rate-limiting`);
}

const remember = (map, email, day) => {
  const e = String(email || '').trim().toLowerCase().replace(/^.*<|>$/g, '');
  if (e.includes('@') && (!map.has(e) || map.get(e) > day)) map.set(e, day);
};

/** Brevo send requests over the last `days` (Brevo keeps about 90), as address → first day seen. */
async function brevoRecipients(apiKey, { fetchImpl = fetch, now = new Date(), days = 90 } = {}) {
  const sent = new Map();
  const iso = (d) => d.toISOString().slice(0, 10);
  for (let back = 0; back < days; back += 30) {
    const end = new Date(now.getTime() - back * DAY_MS);
    const start = new Date(now.getTime() - Math.min(back + 29, days - 1) * DAY_MS);
    for (let offset = 0; ; offset += 2500) {
      const body = await getJson(fetchImpl, `https://api.brevo.com/v3/smtp/statistics/events?startDate=${iso(start)}&endDate=${iso(end)}&event=requests&limit=2500&offset=${offset}&sort=asc`, { 'api-key': apiKey, accept: 'application/json' });
      const events = body.events || [];
      for (const e of events) remember(sent, e.email, String(e.date || '').slice(0, 10));
      if (events.length < 2500) break;
    }
  }
  return sent;
}

/** Every email Resend still lists, as address → first day seen. */
async function resendRecipients(apiKey, { fetchImpl = fetch } = {}) {
  const sent = new Map();
  let after = null;
  for (let page = 0; page < 1000; page++) {
    const body = await getJson(fetchImpl, `https://api.resend.com/emails?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`, { Authorization: `Bearer ${apiKey}` });
    const data = body.data || [];
    for (const e of data) for (const to of [].concat(e.to || [])) remember(sent, to, String(e.created_at || '').slice(0, 10));
    if (!body.has_more || !data.length) break;
    after = data[data.length - 1].id;
  }
  return sent;
}

/** Tracker rows in the desktop sender's format: Timestamp,Name,Email,Status. */
function trackerCsv(sources) {
  const lines = ['Timestamp,Name,Email,Status'];
  const merged = new Map();
  for (const [source, map] of sources) for (const [email, day] of map) if (!merged.has(email) || merged.get(email).day > day) merged.set(email, { day, source });
  for (const [email, { day, source }] of [...merged].sort((a, b) => a[1].day.localeCompare(b[1].day) || a[0].localeCompare(b[0]))) lines.push(`${day},,${email},Sent (rebuilt from ${source} history)`);
  return { csv: lines.join('\r\n') + '\r\n', count: merged.size };
}

module.exports = { brevoKey, brevoRecipients, resendRecipients, trackerCsv };
