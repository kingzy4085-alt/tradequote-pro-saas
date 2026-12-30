// The gate every new lead passes: never someone already emailed, only an address on the business's own site,
// no "no solicitation" notice, one of the four trades. Fake businesses, files and fetches only.
import { describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { templateFor, tradeOf } from '@/lib/outreach-sequence';
import { fakeSupabase } from './helpers/fake-supabase';

const require = createRequire(import.meta.url);
const { COLUMNS, allRows, checkRows, filterLeads, historyFiles, parseArgs } = require('../outreach/import-leads.cjs');
const { addressesIn, baseDomain, canonicalEmail, historyError, readHistory } = require('../outreach/known-contacts.cjs');
const { isNotOwnSite } = require('../outreach/own-site.cjs');
const { refusesEmail } = require('../outreach/refusal.cjs');
const { CORE_TRADES, normalizeTrade, tradeWords, workLabel } = require('../outreach/trades.cjs');
const { fetchPage, recoverRows, toCsv } = require('../outreach/recover-prospects.cjs');
const { collect } = require('../outreach/rebuild-tracker.cjs');
const { parseCsv } = require('../scripts/import-leads-to-supabase.cjs');
const d = require('../outreach/discover-leads.cjs');

const TODAY = new Date().toISOString().slice(0, 10);
const tmp = () => mkdtempSync(path.join(tmpdir(), 'gate-'));
const row = (extra = {}) => ({ email: 'info@oak-framing.example', first_name: '', company_name: 'Oak Framing', trade_category: 'framing', province: 'SK', city: 'Regina', website: 'https://oak-framing.example', source: 'https://oak-framing.example/contact', found_on: TODAY, casl_basis: 'published_business_address', relevance: 'They do framing and finish carpentry', refusal_checked: 'yes', status: 'pending', ...extra });
const reasonFor = (extra = {}) => checkRows([row(extra)]).refused[0]?.reason;

describe('trades', () => {
  it('agrees with tradeOf(), which picks the email, for everything it knows', () => {
    for (const t of ['Electrical', 'electrician', 'Plumbing', 'plumber', 'Plumbing & Heating', 'HVAC', 'heating', 'cooling', 'furnace repair', 'refrigeration', 'mechanical', 'carpenter', 'General Carpenter', 'finish carpentry', 'framing', 'general contractor', 'renovation', 'Renovations', 'renovator', 'electrical and heating']) {
      expect([t, normalizeTrade(t)]).toEqual([t, tradeOf(t)]);
    }
  });

  it('stores spellings tradeOf() does not know in one it does', () => {
    for (const t of ['framer', 'Framers', 'remodelling', 'joinery']) expect(tradeOf(normalizeTrade(t))).toBe('carpenter');
    expect(templateFor(1, tradeOf(normalizeTrade('framer')))).toBe('step-1-carpenter');
    expect(normalizeTrade('')).toBeNull();
    for (const t of ['roofing', 'landscaping', 'constructor', 'picture frames']) expect(normalizeTrade(t)).toBeUndefined();
  });

  it('knows a carpenter by the trade itself, not by decks or drywall alone', () => {
    expect(tradeWords('House framing, finish carpentry and decks', 'carpenter')).toEqual(['finish carpentry', 'framing', 'decks']);
    expect(tradeWords('Kitchen renovations and basements', 'carpenter')).toEqual(['renovations', 'basements']);
    expect(tradeWords('Decks, stairs and drywall', 'carpenter')).toEqual([]);
    // one word in two forms is still one word
    expect(tradeWords('Renovation company. Renovations.', 'carpenter')).toEqual(['renovation']);
    expect(workLabel('carpenter', ['framing', 'decks'])).toBe('carpentry');
    expect(workLabel('carpenter', ['renovations', 'basements'])).toBe('renovation');
    expect(workLabel('hvac', ['furnace'])).toBe('heating and cooling');
  });
});

describe('a request not to be emailed', () => {
  it.each([
    'No solicitation.', 'NO-SOLICITATION', 'No soliciting please', 'No solicitors', 'Please do not solicit', 'Solicitations are not welcome here',
    'No unsolicited e-mail', 'Unsolicited emails will be deleted', 'We do not accept unsolicited offers', 'Please don’t send unsolicited messages',
    'No marketing emails', 'No sales or marketing calls', 'No cold calls or emails', 'No cold emails, please', 'No commercial electronic messages', 'No vendors', 'No telemarketers', 'No advertising',
    'Do not email us marketing or promotions', 'Please do not use this address for marketing purposes', "Don't add this address to any mailing list", 'This address must not be used for sales pitches', 'Do not contact us with sales pitches',
    'We do not accept marketing emails', 'We do not wish to receive commercial emails', 'Marketing emails will be ignored', 'Sales calls are not accepted',
    'Publishing this address is not consent to receive commercial electronic messages', 'This does not constitute consent to marketing emails',
    'No marketing', 'No marketing, please.', 'No spam please', 'Please, no spam', 'No promotional material', 'Vendors: do not contact us', 'Vendors, please do not email', 'No SEO or web design offers', 'No SEO', 'No unwanted emails', 'Agencies: do not call.', 'We do not accept solicitation', 'We do not accept sales calls', 'We do not allow this address to be used for marketing', 'We ask that you do not send us marketing', 'We will never send you spam. Do not send us marketing.', 'We do not consent to receive marketing messages',
    'Pas de sollicitation', 'Aucune sollicitation', 'Courriels non sollicités interdits', 'Aucun message commercial', 'Pas de publicité',
  ])('is seen: %s', (text) => {
    expect(refusesEmail(text)).toBe(true);
  });

  it('is seen through tags, entities, curly quotes, picture text and form hints', () => {
    expect(refusesEmail('<p>No <b>solic&shy;itation</b></p>'.replace('&shy;', '\u00ad'))).toBe(true);
    expect(refusesEmail('<p>Do&nbsp;not&nbsp;<em>send</em> us marketing</p>')).toBe(true);
    expect(refusesEmail('<img src="a.png" alt="No solicitation">')).toBe(true);
    expect(refusesEmail('<textarea placeholder="No sales pitches please"></textarea>')).toBe(true);
    expect(refusesEmail('<p>no unsoli\u200bcited email</p>')).toBe(true);
  });

  it.each([
    'Email us for a free quote on your renovation', 'No job too small. Call or email us today!', 'Do not hesitate to contact us about commercial work', "Don't wait, send us a message about your project",
    'We do residential and commercial framing', 'No spam, unsubscribe anytime', 'We will never send you spam', "We'll never email you marketing", 'We do not use your information for marketing', 'You are not required to consent to receive marketing messages', "Some agencies don't call back. We do.", "Suppliers don't call us back either", 'We never share your address. No spam.', 'No marketing fluff, just solid framing', 'Our vendors do not cut corners', 'Vendors and suppliers: contact us', 'We stock no bulk materials', 'Web design by Pixel Shop', 'No sales pressure, just honest quotes', 'Contact our sales office', 'Commercial and residential calls are welcome', 'Veuillez solliciter une soumission par courriel',
    '<script>var t = "no solicitation"</script><p>Framing crew</p><!-- no unsolicited email -->',
  ])('is not imagined: %s', (text) => {
    expect(refusesEmail(text)).toBe(false);
  });
});

describe('only the business’s own website can be the source of an address', () => {
  it('knows directories, social, jobs, news, permits and contact databases', () => {
    for (const u of ['https://www.yellowpages.ca/bus/x', 'https://ca.indeed.com/cmp/x', 'https://www.jobbank.gc.ca/x', 'https://www.cbc.ca/news/x', 'https://www.buildzoom.com/x', 'https://sasktenders.ca/x', 'https://www.facebook.com/x', 'https://www.zoominfo.com/c/x', 'https://homestars.com/x', 'https://www.saskatchewan.ca/x']) expect([u, isNotOwnSite(u)]).toEqual([u, true]);
    for (const u of ['https://oak-framing.example/contact', 'https://talentedcarpentry.example', 'https://xframing.ca', 'https://monsterdecks.ca']) expect([u, isNotOwnSite(u)]).toEqual([u, false]);
  });

  it('refuses a row whose proof is anywhere else', () => {
    expect(reasonFor()).toBeUndefined();
    for (const source of ['https://www.yellowpages.ca/bus/oak', 'https://www.jobbank.gc.ca/posting/1', 'https://www.cbc.ca/news/oak']) {
      expect(reasonFor({ source })).toMatch(/^source is a directory/);
      // calling it a disclosed address doesn't get round it, nor does naming the directory as their website
      expect(reasonFor({ source, casl_basis: 'disclosed_business_address' })).toMatch(/^source is a directory/);
      expect(reasonFor({ source, website: source })).toMatch(/^source is a directory/);
    }
    // a list nobody has named above
    expect(reasonFor({ source: 'https://city-permits.example/2026/12' })).toBe("source is not on the business's own website");
    expect(reasonFor({ email: 'oak@gmail.com', website: '' })).toMatch(/^website is empty/);
    expect(reasonFor({ email: 'oak@gmail.com' })).toBeUndefined();
    // someone who asked us through a social page gave consent there: nothing was published or looked up
    expect(reasonFor({ source: 'https://www.facebook.com/scopeiron', casl_basis: 'express_consent' })).toBeUndefined();
  });

  it('refuses a site that is the "own website" of several different businesses in one file', () => {
    const list = (email: string, company_name: string) => row({ email, company_name, website: 'https://members.example', source: 'https://members.example/list' });
    const { leads, refused } = checkRows([list('a@one.example', 'One'), row(), list('b@gmail.com', 'Two')]);
    expect(leads).toHaveLength(1);
    expect(refused.map((r: { row: number }) => r.row)).toEqual([2, 4]);
    expect(refused[0].reason).toMatch(/several businesses/);
  });

  it('leaves website blank when nothing shows the page is theirs, so the importer refuses the row', async () => {
    const page = 'https://members.buildersassoc.example/oak';
    const from = async (email: string) => (await recoverRows([{ email, company_name: 'Oak Framing', province: 'sk', trade: 'framing', source_url: page, consent_basis: 'implied_conspicuous_publication' }], { readPage: async (u: string) => (u === page ? email : ''), today: TODAY })).rows;
    for (const [email, reason] of [['info@oak-framing.example', /not on the business's own website/], ['oak@gmail.com', /^website is empty/]] as const) {
      const rows = await from(email);
      expect(rows[0].website).toBe('');
      expect(checkRows(parseCsv(toCsv(rows))).refused[0].reason).toMatch(reason);
    }
  });

  it('turns a recovered prospect down when any page could not be read, but not when one does not exist', async () => {
    const prospect = { email: 'info@oak.example', company_name: 'Oak', province: 'sk', trade: 'carpenter', source_url: 'https://oak.example/about', consent_basis: 'implied_conspicuous_publication' };
    const status = { value: 404 };
    vi.stubGlobal('fetch', async (u: string) => (u.endsWith('/about') ? new Response('info@oak.example') : new Response('x', { status: status.value })));
    try {
      for (status.value of [404, 410]) expect((await recoverRows([prospect], { readPage: fetchPage })).rows).toHaveLength(1);
      for (status.value of [403, 429, 500]) expect((await recoverRows([prospect], { readPage: fetchPage })).skipped[0].reason).toMatch(/could not be ruled out/);
      vi.stubGlobal('fetch', async () => { throw new Error('timeout'); });
      expect(await fetchPage('https://oak.example/')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('applies to recovered prospects too, and reads every page for a refusal', async () => {
    const prospect = (extra = {}) => ({ email: 'info@oak-framing.example', company_name: 'Oak Framing', province: 'sk', trade: 'framing', source_url: 'https://oak-framing.example/about', consent_basis: 'implied_conspicuous_publication', do_not_contact: false, evidence_note: '', ...extra });
    const pages: Record<string, string> = { 'https://oak-framing.example/about': 'info@oak-framing.example' };
    const readPage = async (u: string) => pages[u] ?? '';
    const ok = await recoverRows([prospect()], { readPage, today: TODAY });
    expect(ok.rows[0]).toMatchObject({ trade_category: 'carpenter', source: 'https://oak-framing.example/about', found_on: TODAY });
    expect(ok.rows[0].relevance).toContain('carpentry');
    expect(checkRows(parseCsv(toCsv(ok.rows))).refused).toEqual([]);
    pages['https://oak-framing.example/contact'] = 'no unsolicited email';
    expect((await recoverRows([prospect()], { readPage })).skipped[0].reason).toMatch(/not to be sent unsolicited/);
    expect((await recoverRows([prospect({ source_url: 'https://www.yellowpages.ca/oak' })], { readPage })).skipped[0].reason).toMatch(/directory/);
    expect((await recoverRows([prospect({ email: 'Info+x@oak-framing.example' })], { readPage, knownEmails: new Set(['info@oak-framing.example']) })).skipped[0].reason).toMatch(/already a lead/);
  });
});

describe('one spelling per mailbox', () => {
  it('ignores case, spaces, tags and stray characters, and dots only at Gmail', () => {
    for (const e of ['Oak.Framing+quotes@Gmail.com', ' oakframing@googlemail.com ', "'oakframing@gmail.com'", 'mailto:oak.framing@gmail.com', 'oak\u200bframing@gmail.com', '(oakframing@gmail.com).']) expect(canonicalEmail(e)).toBe('oakframing@gmail.com');
    expect(canonicalEmail('Pat.Lee+web@Shop.example')).toBe('pat.lee@shop.example');
    expect(canonicalEmail("o'brien@shop.example")).toBe("o'brien@shop.example");
    expect(canonicalEmail('not an address')).toBe('');
    expect(baseDomain('mail.shop.ca')).toBe('shop.ca');
    expect(baseDomain('shop.sk.ca')).toBe('shop.sk.ca');
    expect(baseDomain('other.sk.ca')).not.toBe(baseDomain('shop.sk.ca'));
  });

  it('finds addresses however a history file separates them', () => {
    expect([...addressesIn('A <One@a.example>;mailto:two@b.example|three@c.example/four@d.example,"o\'neil@e.example"')]).toEqual(['one@a.example', 'two@b.example', 'three@c.example', 'four@d.example', "o'neil@e.example"]);
  });
});

describe('nobody emailed before is new', () => {
  const lead = (email: string, extra = {}) => ({ email, company_name: '', consent_basis: 'published_business_address', consent_source: '', ...extra });
  const tables = () => ({
    outreach_leads: ['pending', 'processing', 'sent', 'replied', 'bounced', 'dnc', 'uncertain'].map((status) => ({ email: `${status}@${status}-co.example`, status, company_name: '', consent_source: null as string | null })),
    outreach_send_log: [{ email: 'Logged.Once@Gmail.com' }],
    outreach_prospects: [{ email: 'Never@Again.example', do_not_contact: true }, { email: 'maybe@maybe-co.example', do_not_contact: false }],
    outreach_suppressions: [{ email: 'Stop@stopped.example', domain: null }, { email: null, domain: 'Blocked.example' }],
    email_unsubscribes: [{ email: 'Gone@Left.example', scope: 'marketing' }],
  });
  const byHand = new Set(['Boss+old@by-hand.example', 'hand.sent@gmail.com']);
  const run = async (leads: object[], db = tables()) => filterLeads(fakeSupabase(db), leads, byHand);

  it('catches every source, in any spelling, and counts each reason without an address', async () => {
    const out = await run([
      ...tables().outreach_leads.map((l) => lead(l.email.replace('@', '+x@'))),
      lead('loggedonce+new@googlemail.com'),
      lead('stop+a@stopped.example'),
      lead('info@mail.blocked.example'),
      lead('gone@left.example'),
      lead('boss@by-hand.example'),
      lead('handsent@gmail.com'),
    ]);
    expect(out.fresh).toEqual([]);
    expect(out.reasons).toEqual({
      'already a lead (any status)': 7,
      'already in the send log': 1,
      'address is on the suppression list': 1,
      'domain is on the suppression list': 1,
      'unsubscribed from marketing email': 1,
      'already emailed or ruled out by hand (send history files)': 2,
    });
    expect(JSON.stringify(out.reasons)).not.toContain('@');
    expect(out).toMatchObject({ optedOut: 3, known: 10, sameBusiness: 0 });
  });

  it('drops anyone marked do-not-contact in the older prospect list, and only them', async () => {
    const out = await run([lead('never+x@again.example'), lead('maybe@maybe-co.example')]);
    expect(out.fresh.map((l: { email: string }) => l.email)).toEqual(['maybe@maybe-co.example']);
    expect(out.reasons).toEqual({ 'marked do-not-contact in the older prospect list': 1 });
  });

  it('a do-not-contact prospect blocks its whole business, but free mail blocks one mailbox', async () => {
    const db = tables();
    db.outreach_prospects.push({ email: 'stop.me@gmail.com', do_not_contact: true });
    const out = await run([lead('sales@mail.again.example'), lead('someone@gmail.com', { consent_source: 'https://again.example/contact' }), lead('stopme@gmail.com'), lead('else@gmail.com')], db);
    expect(out.fresh.map((l: { email: string }) => l.email)).toEqual(['else@gmail.com']);
    expect(out.reasons).toEqual({ 'same business as one marked do-not-contact': 2, 'marked do-not-contact in the older prospect list': 1 });
  });

  it('flags the same business by domain or by the site it published on, never by a free-mail domain', async () => {
    const out = await run([
      lead('office@by-hand.example'),
      lead('office@mail.sent-co.example'),
      // a free address shown on the site of a business emailed by hand
      lead('someone@gmail.com', { consent_source: 'https://www.by-hand.example/contact' }),
      lead('newshop@gmail.com', { consent_source: 'https://new-shop.example' }),
      lead('fresh@sasktel.net', { consent_source: 'https://fresh-shop.example' }),
      lead('second@gmail.com', { consent_source: 'https://fresh-shop.example/contact' }),
    ]);
    expect(out.fresh.map((l: { email: string }) => l.email)).toEqual(['newshop@gmail.com', 'fresh@sasktel.net']);
    expect(out.sameBusiness).toBe(4);
  });

  it('does not treat our own signup page as a lead’s website', async () => {
    const asked = (email: string) => lead(email, { consent_basis: 'express_consent', consent_source: 'https://scopeiron.example/signup' });
    const db = tables();
    db.outreach_leads.push({ email: 'first@first-co.example', status: 'sent', company_name: '', consent_source: 'https://scopeiron.example/signup' });
    db.outreach_send_log.push({ email: 'support@scopeiron.example' });
    expect((await run([asked('a@a-co.example'), asked('b@b-co.example')], db)).fresh).toHaveLength(2);
  });

  it('catches one mailbox spelled two ways inside a file', () => {
    expect(checkRows([row(), row({ email: 'Info+2@oak-framing.example' })]).refused).toEqual([{ row: 3, reason: 'email is repeated in this file' }]);
  });

  it('reads a list to its end even when the server returns short pages, in a fixed order', async () => {
    const orders: string[] = [];
    const data = Array.from({ length: 7 }, (_, i) => ({ email: `p${i}@x.example` }));
    const query = { select: () => query, order: (c: string) => { orders.push(c); return query; }, range: async (from: number) => ({ data: data.slice(from, from + 3), error: null }) };
    expect(await allRows({ from: () => query }, 'outreach_leads', 'email, domain')).toHaveLength(7);
    expect(orders.slice(0, 2)).toEqual(['email', 'domain']);
  });
});

describe('the history files fail closed', () => {
  const setup = (tracker: string | Buffer | null, suppressed: string | null = '') => {
    const dir = tmp();
    const t = path.join(dir, 'tracker.csv');
    const s = path.join(dir, 'suppressed.txt');
    if (tracker !== null) writeFileSync(t, tracker);
    if (suppressed !== null) writeFileSync(s, suppressed);
    return { dir, t, s, files: (extra: string[] = []) => historyFiles(t, s, extra, []) };
  };
  const good = 'Timestamp,Name,Email,Status\r\n2026-12-01,,Past@shop.example,Sent\r\n';

  it('names a source that is missing, empty or unreadable', () => {
    const missing = setup(null);
    expect(readHistory(missing.files()).problems[0]).toMatch(/^the hand tracker \(looked in .*\) was not found/);
    const empty = setup('Timestamp,Name,Email,Status\r\n');
    expect(readHistory(empty.files()).problems[0]).toMatch(/^the hand tracker .* is empty/);
    const noOptOuts = setup(good, null);
    expect(readHistory(noOptOuts.files()).problems[0]).toMatch(/^the suppression file .* was not found/);
    const extra = setup(good);
    expect(readHistory(extra.files([path.join(extra.dir, 'nope.csv')])).problems[0]).toMatch(/^a --history file .* was not found/);
    const folder = setup(null);
    mkdirSync(folder.t);
    expect(readHistory(folder.files(), { noHistory: true }).problems[0]).toMatch(/could not be read/);
    const binary = setup(Buffer.from(good, 'utf16le'));
    expect(readHistory(binary.files()).problems[0]).toMatch(/not a plain text file/);
    for (const x of [missing, empty, noOptOuts, extra, folder, binary]) rmSync(x.dir, { recursive: true });
  });

  it('reads PowerShell’s UTF-16, an empty opt-out list and extra files', () => {
    const x = setup(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(good, 'utf16le')]));
    const more = path.join(x.dir, 'recovered.csv');
    writeFileSync(more, 'to\nolder@else.example\n');
    const out = readHistory(x.files([more]));
    expect(out.problems).toEqual([]);
    expect([...out.emails]).toEqual(['past@shop.example', 'older@else.example']);
    rmSync(x.dir, { recursive: true });
  });

  it('the no-history flag excuses only a missing or empty history, and still uses one that is there', () => {
    const missing = setup(null);
    expect(readHistory(missing.files(), { noHistory: true }).problems).toEqual([]);
    const noOptOuts = setup(null, null);
    expect(readHistory(noOptOuts.files(), { noHistory: true }).problems).toHaveLength(1);
    const present = setup(good);
    expect([...readHistory(present.files(), { noHistory: true }).emails]).toEqual(['past@shop.example']);
    for (const x of [missing, noOptOuts, present]) rmSync(x.dir, { recursive: true });
  });

  it('the flag never excuses a file the operator named', () => {
    const x = setup(null);
    const empty = path.join(x.dir, 'empty.csv');
    writeFileSync(empty, 'to\n');
    const { problems } = readHistory(x.files([path.join(x.dir, 'mistyped.csv'), empty]), { noHistory: true });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/mistyped\.csv\) was not found/);
    expect(problems[1]).toMatch(/empty\.csv\) is empty/);
    rmSync(x.dir, { recursive: true });
  });

  it('still reads an old Desktop tracker once a new one exists, and never counts one file twice', () => {
    const x = setup(good);
    const old = path.join(x.dir, 'Desktop', 'outreach_tracker.csv');
    mkdirSync(path.dirname(old));
    writeFileSync(old, 'Timestamp,Name,Email,Status\r\n2026-11-01,,earlier@shop.example,Sent\r\n');
    expect([...readHistory(historyFiles(x.t, x.s, [], [old])).emails]).toEqual(['past@shop.example', 'earlier@shop.example']);
    expect(readHistory(historyFiles(old, x.s, [], [old])).sources).toHaveLength(2);
    writeFileSync(old, '');
    expect(readHistory(historyFiles(x.t, x.s, [], [old]), { noHistory: true }).problems[0]).toMatch(/^an old hand tracker .*Desktop.* is empty/);
    // the way forward is to move that file, not to rebuild a good tracker or use the flag
    const message = historyError(readHistory(historyFiles(x.t, x.s, [], [old])).problems);
    expect(message).toContain(old);
    expect(message).toMatch(/Move that empty old file somewhere else.*don't delete it/);
    expect(message).not.toMatch(/rebuild|--no-send-history-exists/);
    writeFileSync(x.t, '');
    expect(historyError(readHistory(historyFiles(x.t, x.s, [], [old])).problems)).toMatch(/rebuild the tracker/);
    writeFileSync(old, Buffer.from('a@b.example', 'utf16le'));
    expect(readHistory(historyFiles(x.t, x.s, [], [old])).problems[1]).toMatch(/^an old hand tracker .* could not be read/);
    rmSync(x.dir, { recursive: true });
  });

  it('import and discovery both look for the old Desktop tracker', () => {
    const x = setup(good);
    mkdirSync(path.join(x.dir, 'Desktop'));
    writeFileSync(path.join(x.dir, 'Desktop', 'outreach_tracker.csv'), '');
    const file = path.join(x.dir, 'leads.csv');
    writeFileSync(file, toCsv([row()]));
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^onedrive/i.test(k))), HOME: x.dir, USERPROFILE: x.dir, OUTREACH_TRACKER_PATH: x.t, SUPPRESSION_PATH: x.s, NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' };
    for (const args of [['outreach/import-leads.cjs', file, '--write'], ['outreach/discover-leads.cjs', '--out', path.join(x.dir, 'o.csv')]]) {
      let said = '';
      try {
        execFileSync(process.execPath, ['--require', path.join(__dirname, 'fixtures', 'discovery', 'no-network.cjs'), ...args], { env, encoding: 'utf8', stdio: 'pipe' });
      } catch (err) {
        said = (err as { stderr: string }).stderr;
      }
      expect(said).toMatch(/an old hand tracker .*Desktop.* is empty/);
    }
    rmSync(x.dir, { recursive: true });
  });

  it('reads options strictly, so a mistyped flag cannot pass unnoticed', () => {
    expect(parseArgs(['a.csv', '--history', 'old.csv', '--write'])).toEqual({ file: 'a.csv', history: ['old.csv'], noHistory: false });
    expect(parseArgs(['--no-send-history-exists', 'a.csv'])).toMatchObject({ file: 'a.csv', noHistory: true });
    expect(() => parseArgs(['a.csv', '--no-history'])).toThrow(/Unknown option/);
    expect(() => parseArgs(['a.csv', '--history', '--write'])).toThrow(/needs a file path/);
  });

  it('rebuilds a tracker only from both providers', async () => {
    await expect(collect({ BREVO_API_KEY: 'xkeysib-a' })).rejects.toThrow(/RESEND_API_KEY is not set/);
    await expect(collect({ RESEND_API_KEY: 're_a' })).rejects.toThrow(/BREVO_API_KEY is not set/);
  });

  it('--write stops before the database on an empty tracker; the flag lets it go on', () => {
    const run = (args: string[], tracker: string) => {
      const x = setup(tracker);
      const file = path.join(x.dir, 'leads.csv');
      writeFileSync(file, `${COLUMNS.join(',')}\r\n${COLUMNS.map((c: string) => `"${(row() as Record<string, string>)[c]}"`).join(',')}\r\n`);
      const env = { ...process.env, HOME: x.dir, USERPROFILE: x.dir, OUTREACH_TRACKER_PATH: x.t, SUPPRESSION_PATH: x.s, NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' };
      try {
        return execFileSync(process.execPath, ['--require', path.join(__dirname, 'fixtures', 'discovery', 'no-network.cjs'), 'outreach/import-leads.cjs', file, ...args], { env, encoding: 'utf8', stdio: 'pipe' });
      } catch (err) {
        const e = err as { stdout: string; stderr: string };
        return e.stdout + e.stderr;
      } finally {
        rmSync(x.dir, { recursive: true });
      }
    };
    const refused = run(['--write'], '');
    expect(refused).toMatch(/--write is refused: the hand tracker .* is empty/);
    expect(refused).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY are needed/);
    expect(run(['--write', '--no-send-history-exists'], '')).toMatch(/SUPABASE_SERVICE_ROLE_KEY are needed/);
    const fine = run(['--write'], good);
    expect(fine).toMatch(/Checked against the hand tracker: 1 address/);
    expect(fine).not.toContain('past@shop.example');
  });
});

describe('finding carpenters, end to end', () => {
  type Page = { body?: string; status?: number; url?: string };
  const web = (pages: Record<string, Page>, elements: object[]) => async (url: string) => {
    const page = url.includes('overpass') ? { body: JSON.stringify({ elements }) } : (pages[url] ?? { status: 404 });
    const status = page.status ?? 200;
    return { ok: status < 400, status, url: page.url ?? url, headers: { get: () => 'text/html' }, text: async () => page.body ?? '', json: async () => JSON.parse(page.body ?? '') } as unknown as Response;
  };
  const empty = () => ({ outreach_leads: [], outreach_send_log: [], outreach_prospects: [], outreach_suppressions: [], email_unsubscribes: [] });
  const listing = (id: number, tags: object) => ({ type: 'node', id, tags });
  const go = (pages: Record<string, Page>, elements: object[], extra = {}) => d.discover({ provinces: ['SK'], tables: empty(), fetchImpl: web(pages, elements), wait: async () => {}, today: TODAY, pauseMs: 0, retryMs: 0, concurrency: 1, ...extra });

  it('takes carpenters, framers and renovators through to a lead the carpenter email goes to', async () => {
    const out = await go(
      {
        'https://oak.example/': { body: '<p>Finish carpentry, stairs and trim. info@oak.example</p>' },
        'https://frames.example/': { body: '<p>House framing and additions</p>' },
        'https://frames.example/contact': { body: '<a href="mailto:Office@frames.example">Email</a>' },
        'https://reno.example/': { body: '<p>Kitchen renovations and basements. reno@gmail.com</p>' },
        'https://towers.example/': { body: '<p>Bridges and highways. info@towers.example</p>' },
      },
      [
        listing(1, { craft: 'carpenter', name: 'Oak Carpentry', website: 'oak.example', 'addr:city': 'Regina' }),
        listing(2, { craft: 'builder', name: 'Prairie Frames', website: 'frames.example' }),
        listing(3, { office: 'construction_company', name: 'Good Reno', website: 'reno.example' }),
        listing(4, { office: 'construction_company', name: 'Tower Builders', website: 'towers.example' }),
        listing(5, { craft: 'carpenter', name: 'Bois Québec', website: 'bois.example', 'addr:postcode': 'J8X 1A1' }),
        listing(6, { craft: 'electrician', name: 'Sparks', website: 'sparks.example' }),
      ],
      { trades: ['carpenter'] },
    );
    expect(out.candidates).toBe(4);
    expect(out.rows.map((r: { source: string; found_on: string; trade_category: string }) => [r.source, r.found_on, r.trade_category])).toEqual([
      ['https://oak.example/', TODAY, 'carpenter'],
      ['https://frames.example/contact', TODAY, 'carpenter'],
      ['https://reno.example/', TODAY, 'carpenter'],
    ]);
    expect(out.rows[0].relevance).toBe('Oak Carpentry does carpentry work in Regina, SK (its site lists finish carpentry, trim, stairs) and publishes this address for business enquiries');
    expect(out.rows[2].relevance).toMatch(/^Good Reno does renovation work in SK/);
    const { leads, refused } = checkRows(parseCsv(toCsv(out.rows)));
    expect(refused).toEqual([]);
    const { fresh } = await filterLeads(fakeSupabase(empty()), leads, new Set());
    expect(fresh).toHaveLength(3);
    for (const l of fresh) expect(templateFor(1, tradeOf(l.trade))).toBe('step-1-carpenter');
  });

  it('turns down a site that moved to a directory, moved to a known business, or did not fully load', async () => {
    const page = '<p>Framing and renovations. shop@gmail.com</p>';
    const one = async (pages: Record<string, Page>, extra = {}) => (await go(pages, [listing(1, { craft: 'carpenter', name: 'Oak Carpentry', website: 'oak.example' })], extra)).results[0].reason;
    expect(await one({ 'https://oak.example/': { body: page, url: 'https://www.yellowpages.ca/oak' } })).toMatch(/directory or social page/);
    expect(await one({ 'https://oak.example/': { body: page, url: 'https://new-oak.example/' } }, { byHand: new Set(['boss@new-oak.example']) })).toMatch(/same website/);
    for (const status of [401, 403, 429, 503]) expect(await one({ 'https://oak.example/': { body: page }, 'https://oak.example/contact': { status } })).toMatch(/could not be ruled out/);
    expect(await one({ 'https://oak.example/': { body: page }, 'https://oak.example/contact': { status: 410 } })).toBeUndefined();
    expect(await one({ 'https://oak.example/': { body: page } }, { byHand: new Set(['s.h.o.p+old@gmail.com']) })).toMatch(/already emailed/);
    const moved = await go({ 'https://oak.example/': { body: page, url: 'https://new-oak.example/' } }, [listing(1, { craft: 'carpenter', name: 'Oak Carpentry', website: 'oak.example' })]);
    expect(moved.rows[0]).toMatchObject({ website: 'https://new-oak.example/', source: 'https://new-oak.example/' });
  });
});

describe('lead files stay out of the public repository', () => {
  it('git ignores them wherever they are saved, but keeps the template', () => {
    for (const f of ['outreach/batch.csv', 'batch.csv', 'docs/batch.csv', 'known-snapshot.json', 'outreach_tracker.csv', 'data/suppressed_recipients.txt', 'C:\\ScopeIron-Local\\discovered-leads-batch-1.csv']) expect(() => execFileSync('git', ['check-ignore', '-q', '--no-index', f])).not.toThrow();
    expect(() => execFileSync('git', ['check-ignore', '-q', '--no-index', 'outreach/leads-template.csv'])).toThrow();
  });

  it('discovery can only read: no insert, update or import in its code', () => {
    const code = readFileSync('outreach/discover-leads.cjs', 'utf8');
    expect(code).not.toMatch(/\.(insert|upsert|update|delete|rpc)\((?!'')/);
  });
});
