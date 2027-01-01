import { planPriceLabel } from '@/lib/plan';

/**
 * The one source for help-centre copy, shared by the public /support page and the in-app
 * How to Use page so the two can never disagree. Every claim here describes behaviour that is
 * live today; when a feature ships, update the article in the same change.
 *
 * Support is asynchronous and in writing only: no phone, no video, no demo calls, and no
 * published response-time promise. The only public address is support@scopeiron.ca.
 */
export const PUBLIC_SUPPORT_EMAIL = 'support@scopeiron.ca';

/** Prefilled body for the support mailto, so a message arrives with what we need to answer it. */
export const SUPPORT_MESSAGE_TEMPLATE = [
  'What I was trying to do:',
  '',
  'Page I was on (paste the address if you can):',
  '',
  'What happened, and what I expected instead:',
  '',
  'Error reference shown on screen, if any:',
  '',
  'Company name on the account:',
  '',
].join('\n');

/** Honest expectations for written support. No invented service-level promise. */
export const ASYNC_EXPECTATIONS: readonly string[] = [
  'Support is in writing, by email. There is no phone line, no video call and no demo to book — the live demo and the free trial are open now, and every answer stays in your inbox where your crew can read it too.',
  'We do not publish a response-time promise we cannot keep. Every message is read; a clear page address, what you pressed and a screenshot get you a useful answer in one round instead of three.',
  'Never send passwords, card numbers or signing links by email. We will never ask for them.',
];

export type HelpCategory = 'Getting started' | 'Troubleshooting' | 'Money, holdback and tax' | 'Account and data';

export interface HelpLink {
  label: string;
  href: string;
  /** 'app' links only make sense signed in; 'public' links only before signup. */
  audience: 'app' | 'public' | 'both';
}

export interface HelpArticle {
  id: string;
  category: HelpCategory;
  question: string;
  answer: readonly string[];
  keywords: string;
  links?: readonly HelpLink[];
}

const price = planPriceLabel();

export const HELP_ARTICLES: readonly HelpArticle[] = [
  {
    id: 'start-trial',
    category: 'Getting started',
    question: 'How do I start, and what does it cost?',
    answer: [
      `Every account starts with a 7-day free trial and no credit card. After that it is ${price} CAD a month for your whole crew — office, foremen and field crew included, with no per-person fee.`,
      'If you do not subscribe when the trial ends, nothing is charged and nothing is deleted: you can still sign in, read everything and download your records. Editing stops until you subscribe.',
    ],
    keywords: 'trial free price cost 299 signup sign up credit card subscribe whole crew seats',
    links: [
      { label: 'Start the free trial', href: '/signup', audience: 'public' },
      { label: 'See pricing', href: '/pricing', audience: 'public' },
      { label: 'Billing', href: '/settings/billing', audience: 'app' },
    ],
  },
  {
    id: 'calculator-to-estimate',
    category: 'Getting started',
    question: 'How does a calculator result become an estimate?',
    answer: [
      'The free calculators and quote tools need no login. Build a quote on the site, and when you start a trial that quote opens as your first estimate, ready to edit.',
      'Inside the app, open Estimates and press Start from template to open a common job with starting prices, or press "+ New Estimate" for a blank one, then click its name to open it. Add lines with quantity, material cost and labour hours — totals, markup and tax update as you type. Press Save.',
      'Calculator prices are dated reference baselines, not a quote. Confirm them with your supplier before you send a price, and replace them with your own saved prices in the Price Book.',
    ],
    keywords: 'calculator estimate quote takeoff priced lines first estimate convert template start from template save as template',
    links: [
      { label: 'Free calculators', href: '/free-calculators', audience: 'both' },
      { label: 'Quote tools', href: '/tools', audience: 'both' },
      { label: 'Estimates', href: '/estimates', audience: 'app' },
    ],
  },
  {
    id: 'estimate-to-proposal',
    category: 'Getting started',
    question: 'How do I send a proposal for signature?',
    answer: [
      'In the saved estimate, press Create proposal. It shows one price per line with your markup built in, your terms and signature lines.',
      'Enter the client email address and press Email the client. They get a private link where they read it and sign or decline with no account of their own, and you are told when they answer. You can also print it or save it as a PDF.',
      'If they have not answered, we remind them by email on day 2 and day 5. Pause that on the proposal, or turn it off for every proposal under Settings > Company. If they sign on paper, set the proposal to Accepted so the reminders stop.',
      'The signature records the typed name, the drawn signature, the date and time, the network address and the device, and the proposal price is locked. For a contract that needs more than that, ask your lawyer.',
    ],
    keywords: 'proposal send sign signature client link accept decline pdf print reminder follow up',
    links: [
      { label: 'Estimates', href: '/estimates', audience: 'app' },
      { label: 'Proposals', href: '/proposals', audience: 'app' },
    ],
  },
  {
    id: 'proposal-to-invoice',
    category: 'Getting started',
    question: 'The client accepted. How do I get to an invoice?',
    answer: [
      'Set the proposal status to Accepted and press Save, then press Create project. The project takes the contract value, and job costing starts with a budget from the estimate.',
      'On the project, press New invoice or New draw. Both make a draft for you to check, and a draw has its own Create invoice button. Holdback and tax are worked out from your company settings.',
      'Mark sent adds the invoice to Receivables, and Mark paid clears it. When the client pays part of it, record each payment on the invoice: it is marked paid once they add up to the total.',
    ],
    keywords: 'accepted project invoice draw progress billing receivables paid payment contract',
    links: [
      { label: 'Proposals', href: '/proposals', audience: 'app' },
      { label: 'Invoices', href: '/invoices', audience: 'app' },
      { label: 'Job Costing', href: '/job-costing', audience: 'app' },
    ],
  },
  {
    id: 'invite-team',
    category: 'Getting started',
    question: 'How do I invite my crew, and who sees what?',
    answer: [
      'Invite people by email from Team settings and pick their role. The whole crew is included in the one price; there is no per-person fee and no cap on how many you invite.',
      'Field crew see field tools and only their own timecards. Project managers and up see estimates and money. Nobody below project manager approves their own timecard.',
      'Subtrades are tracked as records with insurance and WCB expiry dates; they do not need a login. Clients read and sign proposals from a private link, with no account.',
    ],
    keywords: 'invite team crew role permission access foreman field seats users',
    links: [{ label: 'Team settings', href: '/settings/team', audience: 'app' }],
  },
  {
    id: 'cant-sign-in',
    category: 'Troubleshooting',
    question: "I can't sign in. What do I check first?",
    answer: [
      'Use the exact email address the account or invite was sent to — a personal address and a work address are two different accounts here.',
      'If the password is the problem, use Forgot password on the sign-in page and follow the reset email. Check spam or junk if it does not arrive, and use the newest reset email if you asked more than once.',
      'If you were invited, open the invite email and accept it with that same address. Still stuck? Email support with the address you are signing in with and the exact message on screen. Never send your password.',
    ],
    keywords: 'login sign in password reset forgot locked out invite email access',
    links: [
      { label: 'Sign in', href: '/login', audience: 'public' },
      { label: 'Reset password', href: '/reset-password', audience: 'public' },
    ],
  },
  {
    id: 'proposal-link',
    category: 'Troubleshooting',
    question: "My client's proposal link says it expired or was withdrawn",
    answer: [
      'That message means the private link is no longer live — it expired, was withdrawn, or the address was copied incompletely. The client cannot fix it from their side, and they do not need an account.',
      'Open the proposal in the app and send it again so the client gets a fresh link. Ask them to open the newest email and use the full link, not a forwarded or shortened copy.',
      'To sign, the client types their name and draws a signature on their own phone or computer. To decline, they can add a reason. Either way you are told when they answer.',
    ],
    keywords: 'proposal link expired withdrawn invalid client sign decline portal token',
    links: [{ label: 'Proposals', href: '/proposals', audience: 'app' }],
  },
  {
    id: 'calculator-prices',
    category: 'Troubleshooting',
    question: 'Where do calculator prices come from? Can I quote from them?',
    answer: [
      'Calculator prices are dated reference baselines for planning, shown with their region. They are not live supplier prices and not a quote.',
      'Confirm material prices with your supplier before you send a price to a client. Inside the app, your own saved Price Book prices replace the baselines, so your estimates price the way your shop actually buys.',
      'Check sizing and quantities against the code and manufacturer data that apply to your job.',
    ],
    keywords: 'calculator price accuracy supplier stale baseline reference cost book quote trust',
    links: [
      { label: 'Free calculators', href: '/free-calculators', audience: 'both' },
      { label: 'Price Book', href: '/price-book', audience: 'app' },
    ],
  },
  {
    id: 'save-failed-read-only',
    category: 'Troubleshooting',
    question: 'A save failed, or the app went read-only',
    answer: [
      'If a save fails, the reason shows on screen — nothing fails silently. Read it first: a missing required field and an ended trial are the usual causes.',
      'If your trial or subscription has lapsed, nothing is deleted. You can still sign in and read and download everything, but editing stops until you subscribe from Billing.',
      'If the message does not explain itself, email support with the page address, what you pressed and the exact message or error reference. A screenshot helps.',
    ],
    keywords: 'save failed error read only lapsed expired trial subscription editing stopped 402',
    links: [{ label: 'Billing', href: '/settings/billing', audience: 'app' }],
  },
  {
    id: 'email-not-arriving',
    category: 'Troubleshooting',
    question: 'An email from the app did not arrive',
    answer: [
      'Check spam, junk and promotions folders first, and confirm the address on the record is spelled exactly right — one wrong letter sends it nowhere.',
      'For a proposal, open the proposal and send it again so the client gets a fresh link in a new email. For a password reset, ask once more and use the newest reset email.',
      'If it still does not arrive, email support with the address it was sent to and roughly when. Do not forward signing links to us.',
    ],
    keywords: 'email not received spam junk missing proposal reset invite delivery',
  },
  {
    id: 'page-wont-load',
    category: 'Troubleshooting',
    question: 'A page will not load. Is Scope Iron Pro down?',
    answer: [
      'We do not publish a live status page or an uptime promise, so here is the honest check: reload once, then try the same page on your phone with Wi-Fi off. If it loads there, the problem is the local network or browser, not your account.',
      'Your records are stored server-side, not on the device, so a page that will not load has not deleted anything.',
      'If it fails everywhere, email support with the page address, the time, and a screenshot of what you see. That is the fastest way for us to confirm and fix it.',
    ],
    keywords: 'down outage status page wont load blank error offline server',
  },
  {
    id: 'holdback-explained',
    category: 'Money, holdback and tax',
    question: 'How does holdback work on a progress bill?',
    answer: [
      'Holdback is the portion of each progress payment the client keeps back until the lien period in your province ends, as long as no lien has been claimed against it. In the provinces whose Acts we have read, that portion is ten percent of the work; elsewhere, use the percentage in your contract and check the local lien Act.',
      'Keep a running total of what has been held back on each job and bill it on its own once it is due. The app works holdback out from your company settings on invoices and draws.',
      'This is general information, not legal or tax advice. The Act and your contract decide.',
    ],
    keywords: 'holdback lien progress billing retained release percent province act',
    links: [{ label: 'Holdback calculator and rules', href: '/free-calculators/holdback', audience: 'both' }],
  },
  {
    id: 'tax-explained',
    category: 'Money, holdback and tax',
    question: 'How are GST, HST and provincial tax handled?',
    answer: [
      'You set your tax rates in Company Profile, and new estimates, change orders and invoices start with them. Check the rate on each document before you send it, especially for work in another province.',
      'Tax on holdback can become payable later than tax on the rest of the bill, and provincial sales tax can work differently from GST or HST. The holdback page explains the general rule.',
      'This is general information, not tax advice. Your accountant decides how your company charges and remits tax.',
    ],
    keywords: 'gst hst pst tax rate province charge remit accountant sales tax',
    links: [
      { label: 'Company Profile', href: '/settings/company', audience: 'app' },
      { label: 'Holdback and tax timing', href: '/free-calculators/holdback', audience: 'both' },
    ],
  },
  {
    id: 'markup-margin',
    category: 'Money, holdback and tax',
    question: 'Markup or margin — which one is the app using?',
    answer: [
      'Estimates add your markup on top of cost: a 20 percent markup on $100 of cost sells for $120, which is about a 16.7 percent margin. Markup and margin are not the same number.',
      'Your default markup lives in Company Profile and new estimates start with it. The proposal shows the client one price per line with markup built in — your costs stay yours.',
      'The free markup, margin and true hourly rate calculator shows the difference with your own numbers.',
    ],
    keywords: 'markup margin profit percent cost sell price hourly rate',
    links: [
      { label: 'Markup, margin and hourly rate calculator', href: '/free-calculators/markup-margin-hourly-rate', audience: 'both' },
      { label: 'Company Profile', href: '/settings/company', audience: 'app' },
    ],
  },
  {
    id: 'cancel-and-data',
    category: 'Account and data',
    question: 'How do I cancel, and can I take my data with me?',
    answer: [
      `Cancel from the Billing page, any time, in writing — no call. You keep access to the end of the month you paid for. The price is ${price} CAD a month, with no setup fee or contract term.`,
      'The owner can download every company record in one file at any time, including after a trial or subscription ends. Invoices, payments and payroll hours also download as spreadsheets.',
      'After cancelling, your records can still be read and downloaded. Nothing is held hostage.',
    ],
    keywords: 'cancel cancellation export download data leave delete records spreadsheet',
    links: [
      { label: 'Billing', href: '/settings/billing', audience: 'app' },
      { label: 'Exports', href: '/exports', audience: 'app' },
    ],
  },
  {
    id: 'who-sees-records',
    category: 'Account and data',
    question: 'Who can see our records?',
    answer: [
      'Only people you invite. Access rules are enforced in the database as well as on screen, each company is kept separate, and each person gets a role. Connections are encrypted.',
      'Clients see only the proposal behind their private link. Subtrades you track do not get a login at all.',
    ],
    keywords: 'privacy security who sees access roles company separate encrypted',
    links: [{ label: 'Privacy policy', href: '/legal/privacy', audience: 'both' }],
  },
  {
    id: 'how-support-works',
    category: 'Account and data',
    question: 'How does support work? Is there a phone number?',
    answer: [
      ...ASYNC_EXPECTATIONS,
      `Email ${PUBLIC_SUPPORT_EMAIL} with the page you were on, what you pressed, what you expected, and a screenshot if you can. If an error screen showed a reference, include it.`,
    ],
    keywords: 'support contact email phone call demo video response time help human',
  },
];

export const HELP_CATEGORIES: readonly HelpCategory[] = [
  'Getting started',
  'Troubleshooting',
  'Money, holdback and tax',
  'Account and data',
];

const normalize = (text: string) =>
  text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Ranked help search: every word in the query must appear somewhere in the article;
 * title and keyword hits outrank body hits. An empty query returns everything, in order.
 */
export function searchHelp(query: string, articles: readonly HelpArticle[] = HELP_ARTICLES): HelpArticle[] {
  const words = normalize(query).split(' ').filter(Boolean);
  if (words.length === 0) return [...articles];
  const scored: { article: HelpArticle; score: number }[] = [];
  for (const article of articles) {
    const title = normalize(article.question);
    const keywords = normalize(article.keywords);
    const body = normalize(article.answer.join(' '));
    let score = 0;
    let matched = true;
    for (const word of words) {
      if (title.includes(word)) score += 4;
      else if (keywords.includes(word)) score += 3;
      else if (body.includes(word)) score += 1;
      else {
        matched = false;
        break;
      }
    }
    if (matched) scored.push({ article, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.article);
}

/** The shortest honest path from first look to first invoice. */
export const GETTING_STARTED_PATH: readonly { title: string; text: string; href: string; audience: 'app' | 'public' | 'both' }[] = [
  { title: 'Price it free', text: 'Run a calculator or quote tool for your trade. No login, and the prices are dated baselines to confirm with your supplier.', href: '/free-calculators', audience: 'both' },
  { title: 'Start the trial', text: '7 days free, no credit card. A quote you built on the site opens as your first estimate.', href: '/signup', audience: 'public' },
  { title: 'Build the estimate', text: 'Lines with quantity, material cost and labour hours. Totals, markup and tax update as you type.', href: '/estimates', audience: 'app' },
  { title: 'Send the proposal', text: 'One price per line, your terms, and a private link the client signs or declines with no account.', href: '/proposals', audience: 'app' },
  { title: 'Bill the work', text: 'Accepted proposal becomes a project; invoice or progress draw from there, with holdback and tax worked out.', href: '/invoices', audience: 'app' },
];
