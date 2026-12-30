// Rebuilds the lost hand tracker (outreach_tracker.csv) from Resend's and Brevo's own send history.
// It previews by default; add --write to create C:\ScopeIron-Local\outreach_tracker.csv (or OUTREACH_TRACKER_PATH,
// which is refused inside OneDrive unless --allow-onedrive). It never overwrites a tracker that exists.
//   node outreach/rebuild-tracker.cjs
//   node outreach/rebuild-tracker.cjs --write
// Reads BREVO_API_KEY and RESEND_API_KEY from the environment. Prints counts only, never addresses.
const fs = require('node:fs');
const path = require('node:path');
const { trackerCandidates, findTracker, legacyTrackers } = require('./import-leads.cjs');
const { brevoKey, brevoRecipients, resendRecipients, trackerCsv } = require('./provider-history.cjs');

/** Reads both providers. A provider that can't be read stops the rebuild: a partial tracker would hide people. */
async function collect(env = process.env, opts = {}) {
  const sources = [];
  const brevo = brevoKey(env.BREVO_API_KEY);
  const resend = String(env.RESEND_API_KEY || '').trim();
  if (!brevo && !resend) throw new Error('Neither BREVO_API_KEY nor RESEND_API_KEY is set, so there is no history to rebuild from.');
  // The desktop sender used both, so one alone would leave people out without anyone noticing
  if (!brevo || !resend) throw new Error(`${brevo ? 'RESEND_API_KEY' : 'BREVO_API_KEY'} is not set, so part of the history could not be read and nothing was rebuilt.`);
  sources.push(['Resend', await resendRecipients(resend, opts)]);
  sources.push(['Brevo', await brevoRecipients(brevo, opts)]);
  return sources;
}

async function main() {
  const write = process.argv.includes('--write');
  const existing = findTracker();
  if (existing) return console.log(`A tracker already exists, so nothing was rebuilt: ${existing}`);
  const target = trackerCandidates()[0];
  // A tracker left where the desktop sender kept it must be moved, not silently replaced by a second one
  const legacy = legacyTrackers();
  if (legacy.length) throw new Error(`No tracker at ${target}, but an old one is at ${legacy.join(', ')}. Move it to ${target} instead of rebuilding (nothing was moved or deleted).`);
  const sources = await collect();
  for (const [name, map] of sources) {
    const days = [...map.values()].sort();
    console.log(`${name}: ${map.size} recipient(s)${days.length ? `, ${days[0]} to ${days[days.length - 1]}` : ''}.`);
  }
  const { csv, count } = trackerCsv(sources);
  console.log(`${count} distinct address(es) would go in ${target}.`);
  console.log('Providers keep limited history (Brevo about 90 days), so anything sent before their oldest record is not included.');
  if (!write) return console.log('Preview only. Run again with --write to create the tracker.');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, csv, { flag: 'wx' });
  console.log(`Created ${target}.`);
}

module.exports = { collect };

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });
