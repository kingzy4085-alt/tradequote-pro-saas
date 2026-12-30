// A published address counts only when the business shows it on its OWN website. Directories, social pages,
// job ads, news stories, permit lists and contact databases may say a business exists; they are never where
// an address comes from. (The Federal Court of Appeal said as much about directories in CompuFinder, 2020.)
const { baseDomain, businessName, domainOf, isFreeMail, sameDomain, siteOf } = require('./known-contacts.cjs');

const SUFFIX = '\\.(com|ca|gl|be|ee|org|net|io|co)$';
const NOT_OWN_SITE = new RegExp(
  `(^|\\.)(${[
    // social and maps
    'facebook|fb|instagram|linkedin|twitter|x|threads|google|goo|youtube|tiktok|pinterest|nextdoor|linktr|reddit',
    // directories and review sites
    'yelp|yellowpages|pagesjaunes|homestars|bbb|houzz|kijiji|canada411|411|homeadvisor|angi|n49|canpages|cylex|cylex-canada|trustedpros|renoquotes|bark|thumbtack|foursquare|mapquest|manta|hotfrog|profilecanada|craigslist|opencorporates|openstreetmap|birdeye',
    // job ads
    'indeed|workopolis|glassdoor|ziprecruiter|monster|eluta|jooble|simplyhired|careerjet|talent|jobillico|careerbeacon|saskjobs',
    // permits, tenders and news
    'buildzoom|sasktenders|merx|bidsandtenders|biddingo|constructconnect|cbc|ctvnews|globalnews|theglobeandmail|nationalpost|thestar|leaderpost|thestarphoenix|calgaryherald|edmontonjournal|newswire|sasktoday',
    // contact databases
    'apollo|zoominfo|rocketreach|hunter|lusha|dnb|signalhire|contactout',
  ].join('|')})${SUFFIX}|(^|\\.)(gc\\.ca|gov\\.[a-z]{2}\\.ca|jobs\\.ca|canada\\.ca|saskatchewan\\.ca|ontario\\.ca|alberta\\.ca|gov\\.sk\\.ca)$`,
);

/** True for a page that can name a business but can't be its own site. Takes a URL or a host. */
function isNotOwnSite(value) {
  const raw = String(value || '').trim().toLowerCase();
  const host = /^https?:\/\//.test(raw) ? siteOf(raw) : raw.replace(/^www\./, '');
  return NOT_OWN_SITE.test(host);
}

/** Why a lead row's source can't be proof of a published address, or null when it can. */
function sourceProblem({ email, source, website, basis }) {
  if (!['published_business_address', 'disclosed_business_address'].includes(basis)) return null;
  const host = siteOf(source);
  if (host && isNotOwnSite(host)) return 'source is a directory, social, job, news, permit or contact-database page: find the address on the business\'s own website';
  if (basis !== 'published_business_address') return null;
  if (!host) return 'source must be the page URL where they publish the address';
  if (sameDomain(domainOf(email), host) || sameDomain(siteOf(website), host)) return null;
  return isFreeMail(domainOf(email)) && !siteOf(website) ? 'website is empty: a free-mail address needs the business\'s own website filled in, on the same site as source' : 'source is not on the business\'s own website';
}

/**
 * Rows whose source site is shared by different businesses. That site is a list, not anyone's own, even if
 * nobody has named it above. A business's own domain on its own site never counts against it.
 */
function sharedSources(rows) {
  const owners = new Map();
  const elsewhere = rows.filter((r) => r.consent_basis === 'published_business_address' && !sameDomain(domainOf(r.email), siteOf(r.consent_source)));
  for (const r of elsewhere) {
    const domain = domainOf(r.email);
    const owner = isFreeMail(domain) ? businessName(r.company_name) || r.email : baseDomain(domain);
    const site = siteOf(r.consent_source);
    owners.set(site, (owners.get(site) ?? new Set()).add(owner));
  }
  return elsewhere.filter((r) => owners.get(siteOf(r.consent_source)).size > 1);
}

module.exports = { isNotOwnSite, sharedSources, sourceProblem };
