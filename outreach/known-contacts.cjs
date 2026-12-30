// Who was ever emailed, and whether a new lead is really one of them. Pure functions plus one file reader.
// If a list can't be read, the answer is an error, never "nobody".
const fs = require('node:fs');

// Free and shared mailboxes: many businesses use them, so the domain says nothing about who the business is
const FREE_MAIL = new Set([
  'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.ca', 'outlook.com', 'outlook.ca', 'live.com', 'live.ca', 'msn.com', 'yahoo.com', 'yahoo.ca', 'ymail.com', 'rocketmail.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'mail.com', 'gmx.com', 'zoho.com',
  'shaw.ca', 'telus.net', 'telusplanet.net', 'sasktel.net', 'accesscomm.ca', 'mymts.net', 'mts.net', 'xplornet.com', 'xplornet.ca', 'eastlink.ca', 'bell.net', 'bellaliant.net', 'sympatico.ca', 'rogers.com', 'cogeco.ca', 'cogeco.net', 'videotron.ca', 'nbnet.nb.ca', 'tbaytel.net', 'execulink.com', 'execulink.ca', 'persona.ca', 'nf.sympatico.ca',
]);

const domainOf = (email) => String(email || '').split('@')[1] || '';
const siteOf = (url) => { try { return new URL(String(url || '').trim()).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const businessName = (name) => String(name || '').toLowerCase().replace(/&/g, 'and').replace(/\b(ltd|inc|corp|corporation|limited|co|the)\b/g, '').replace(/[^a-z0-9]/g, '');

/** The same domain, or one inside the other (www.shop.ca and shop.ca). */
const sameDomain = (a, b) => !!a && !!b && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));

/** The part of a domain a business registers: mail.shop.ca and shop.ca are both shop.ca, shop.sk.ca stays whole. */
function baseDomain(domain) {
  const parts = String(domain || '').trim().toLowerCase().replace(/\.+$/, '').split('.');
  const suffix = parts.slice(-2).join('.');
  const long = /^(ab|bc|mb|nb|nf|nl|ns|nt|nu|on|pe|qc|sk|yk|gc)\.ca$/.test(suffix) || /^(co|com|net|org)\.[a-z]{2}$/.test(suffix);
  return parts.slice(long ? -3 : -2).join('.');
}

const isFreeMail = (domain) => FREE_MAIL.has(domain) || FREE_MAIL.has(baseDomain(domain));

/**
 * One spelling per mailbox, for comparing only (the address on file is kept as published). Case, spaces,
 * invisible characters, stray quotes and "+tag" are dropped everywhere; dots only at Gmail, which ignores them.
 */
function canonicalEmail(value) {
  const clean = String(value || '').normalize('NFKC').replace(/[\s\u00ad\u200b-\u200d\u2060\ufeff]/g, '').toLowerCase().replace(/^mailto:/, '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const at = clean.lastIndexOf('@');
  if (at < 1 || at === clean.length - 1) return '';
  let local = clean.slice(0, at);
  let domain = clean.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  local = local.split('+')[0] || local;
  if (domain === 'gmail.com') local = local.replace(/\./g, '') || local;
  return `${local}@${domain}`;
}

/** Every address in a text, as written but lower case. */
const addressesIn = (text) => new Set([...String(text).matchAll(/[^\s@,;:"<>()[\]|/\\]+@[^\s@,;:"<>()[\]|/\\]+/g)].map((m) => m[0].toLowerCase()));

/** A text file as saved by Windows tools too (PowerShell writes UTF-16). Throws on a file that isn't text. */
function readText(file) {
  const bytes = fs.readFileSync(file);
  const text = bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.toString('utf16le') : bytes.toString('utf8');
  if (text.includes('\0')) throw new Error('it is not a plain text file');
  return text.replace(/^\uFEFF/, '');
}

const MOVE_OLD = '. Move that empty old file somewhere else, such as a folder of its own (don\'t delete it), then run this again';
const NO_HISTORY_FLAG = '--no-send-history-exists';

/**
 * Everyone emailed or ruled out outside the database. `files` are {file, what, kind}, kind being 'tracker' (the
 * hand tracker), 'history' (any other record of past sends),
 * 'old' (a tracker left on a Desktop) or 'suppressed' (opt-outs, which may be an empty list).
 * `problems` names each source that is missing, empty or unreadable. The caller must not import while there is
 * one. noHistory excuses a tracker that is missing or empty, and nothing else: a tracker that is there is still
 * used, and one that can't be read, or a file the operator named, is still a problem.
 */
function readHistory(files, { noHistory = false } = {}) {
  const emails = new Set();
  const problems = [];
  const sources = [];
  for (const { file, what, kind, lookedIn } of files) {
    const excused = kind === 'tracker' && noHistory;
    const where = file ?? lookedIn;
    if (!file || !fs.existsSync(file)) {
      if (!excused) problems.push(`${what} (looked in ${where}) was not found`);
      continue;
    }
    let found;
    try {
      found = addressesIn(readText(file));
    } catch (err) {
      problems.push(`${what} (${where}) could not be read: ${err.code || err.message}`);
      continue;
    }
    if (!found.size && kind !== 'suppressed' && !excused) problems.push(`${what} (${where}) is empty: it lists no email addresses${kind === 'old' ? MOVE_OLD : ''}`);
    for (const e of found) emails.add(e);
    sources.push({ what, count: found.size });
  }
  return { emails, problems, sources };
}

/** What a history problem means for the operator, in one message. When the only trouble is an empty old file, moving it is the whole fix. */
const historyError = (problems) => (problems.every((p) => p.endsWith(MOVE_OLD)) ? `${problems.join('; ')}.` : `${problems.join('; ')}. Without it, people already emailed could be emailed again as new. Restore the file, or rebuild the tracker with outreach/rebuild-tracker.cjs. Only if nobody was ever emailed outside this system, add ${NO_HISTORY_FLAG}.`);

/** Addresses and business domains, held in one spelling. Free-mail domains are never a business. */
function contactIndex() {
  const emails = new Set();
  const domains = new Set();
  return {
    emails,
    domains,
    add(value) {
      const e = canonicalEmail(value);
      if (!e) return;
      emails.add(e);
      const d = domainOf(e);
      if (!isFreeMail(d)) domains.add(baseDomain(d));
    },
    hasEmail: (value) => emails.has(canonicalEmail(value)),
    hasDomain: (domain) => !!domain && !isFreeMail(domain) && domains.has(baseDomain(domain)),
  };
}

module.exports = { FREE_MAIL, NO_HISTORY_FLAG, addressesIn, baseDomain, businessName, canonicalEmail, contactIndex, domainOf, historyError, isFreeMail, readHistory, readText, sameDomain, siteOf };
