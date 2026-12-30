// Finds a business's request not to be sent unsolicited email. Under CASL a published address may only be
// used when nothing says that, so this leans toward turning a site down: a wrong "no" costs one lead.

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&commat;/gi, '@')
    .replace(/&period;/gi, '.')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&(rsquo|lsquo|apos);/gi, "'")
    .replace(/&eacute;/gi, 'é')
    .replace(/&amp;/gi, '&');
}

const withoutCode = (html) => String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|template|svg)\b[\s\S]*?<\/\1>/gi, ' ');

/** The words a visitor sees: no scripts, styles, comments or tags. */
function visibleText(html) {
  return decodeEntities(withoutCode(html).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** Visible words plus picture descriptions and form hints, where notices also hide, in one plain spelling. */
function noticeText(html) {
  const hints = [...withoutCode(html).matchAll(/\b(?:alt|title|placeholder|aria-label)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => decodeEntities(m[1] ?? m[2]));
  return [visibleText(html), ...hints]
    .join(' . ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u00ad\u200b-\u200d\u2060]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[-\u2010-\u2015_/]/g, ' ')
    .replace(/\be ?mail/g, 'email')
    .replace(/\s+/g, ' ');
}

const PITCH = '(?:spam|marketing|telemarketing|advertis\\w*|promotion\\w*|commercial (?:electronic|emails?|messages?|purposes?)|sales (?:pitch\\w*|emails?|messages?|calls?|offers?|purposes?|inquiries|enquiries)|cold (?:emails?|calls?)|mailing lists?)';
const REFUSALS = [
  // "unsolicited" and "solicitation" hardly ever appear on a contractor's site except to refuse them
  /\bunsolicited\b/,
  /\bsolicitations?\b|\bsoliciting\b/,
  /\b(?:no|not|non)\b[^.!?]{0,20}\bsolicitors?\b|\bsolicitors?\b[^.!?]{0,30}\b(?:not|prohibited|unwelcome)\b/,
  /\b(?:do not|don't|dont|never|please no|may not|must not) solicit\b/,
  // "no marketing or sales emails", "no cold calls", "no vendors"
  /\bno (?:(?:cold|sales|marketing|promotional|promo|commercial|electronic|advertising|spam|junk|bulk|mass|vendor|supplier|unwanted|seo|web(?:site)? (?:design|development)|digital|lead generation|link building|and|or|&),? )+(?:emails?|messages?|calls?|mail|inquiries|enquiries|offers?|pitch(?:es)?)\b/,
  // "No marketing.", "no promotional material", "no spam please". A bare "no spam" is a newsletter promise, so it needs "please".
  /\bno (?:marketing|promotions?|seo)(?: or spam)?(?: please| thanks| thank you)?\s*(?:[.!?,;:)]|$)/,
  /\bno (?:promotional|marketing|advertising) (?:materials?|content|flyers?|mailers?|correspondence)\b/,
  /\bno spam,? (?:please|thanks|thank you)\b|\bplease,? no (?:spam|marketing)\b/,
  // "Vendors: do not contact us", "Vendors, please do not email." but not "Some agencies don't call back"
  /\b(?:vendors?|suppliers?|sales ?(?:people|persons?|reps?)|marketers?|agencies)\b[^.!?]{0,30}\b(?:do not|don't|dont|may not|must not|should not) (?:contact|email|call|message|write|reach out)(?: to)? (?:us|me|this|our)\b(?! back)|\b(?:vendors?|suppliers?|sales ?(?:people|persons?|reps?)|marketers?|agencies) ?[,:] ?(?:please )?(?:do not|don't|dont) (?:contact|email|call|message|write)\b/,
  /\bno (?:vendors?|sales ?(?:people|persons?|reps?)|telemarketers?|telemarketing|spammers?|advertis(?:ing|ements?)|cold (?:calling|emailing))\b/,
  // "do not email us marketing", "please don't add this address to any mailing list". Not the business's own
  // promise to its customers: "we will never send you spam", "we do not use your information for marketing".
  new RegExp(`(?<!\\bwe |\\bwe'll |\\bwe will |\\bwe would |\\bwe promise |\\bwe promise to |\\bwe also )\\b(?:do not|don't|dont|never|not to|refrain from|may not|must not|not be|cannot be)\\b(?! hesitate| wait| forget| be (?:afraid|shy))[^.!?]{0,60}\\b(?:send\\w*|email\\w*|contact\\w*|used?|using|message|add\\w*|call\\w*)\\b[^.!?]{0,80}\\b${PITCH}`),
  // "we do not accept marketing emails", "we do not allow this address to be used for marketing"
  new RegExp(`\\b(?:do not|don't|dont|does not|will not|not) (?:accept|allow|permit|authorize|give (?:permission|consent)|want|wish to receive|welcome|respond to|reply to|consent to|agree to)\\b[^.!?]{0,60}\\b${PITCH}`),
  // "marketing emails will be deleted"
  /\b(?:marketing|sales|promotional|commercial|cold|advertising|spam|vendor) (?:emails?|messages?|calls?|offers?|inquiries|enquiries|pitches)\b[^.!?]{0,30}\b(?:are|is|will be|will) (?:not|never|prohibited|forbidden|deleted|ignored|blocked|reported|refused|unwelcome|discarded)\b/,
  // "publishing this address is not consent to receive commercial electronic messages"
  /\b(?:not|no|never)\b(?! (?:required|obligated|need|have) to consent)[^.!?]{0,40}\bconsent (?:to|for)\b[^.!?]{0,60}\b(?:emails?|messages?|marketing|commercial)\b/,
  // French, seen on New Brunswick sites. "solliciter une soumission" (ask for a quote) is not a refusal.
  /\bnon sollicite|\bsollicitations?\b/,
  /\b(?:aucun|pas de|ni) (?:courriels?|messages?|publicites?|pourriels?)\b[^.!?]{0,30}\b(?:commercia|publicitaire|promotionnel|marketing|indesirable)|\bpas de (?:publicite|pourriel)/,
];

/** True when a page (HTML or plain text) asks not to be sent unsolicited or marketing email. */
function refusesEmail(html) {
  const text = noticeText(html);
  return REFUSALS.some((r) => r.test(text));
}

module.exports = { decodeEntities, refusesEmail, visibleText };
