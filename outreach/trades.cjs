// The four trades ScopeIron writes to, however a lead list or a map listing spells them.
// The patterns match tradeOf() in lib/outreach-sequence.ts, in the same order, so a lead imported as a
// carpenter gets the carpenter email. tests/outreach-lead-gate.test.ts fails if the two drift apart.

const CORE_TRADES = ['electrical', 'plumbing', 'hvac', 'carpenter'];

/** The trade to store. null when blank, undefined when it is not a trade ScopeIron writes to. */
function normalizeTrade(value) {
  const t = String(value || '').trim().toLowerCase();
  if (!t) return null;
  if (/electric/.test(t)) return 'electrical';
  if (/plumb/.test(t)) return 'plumbing';
  if (/hvac|heating|cooling|furnace|refrigeration|mechanical/.test(t)) return 'hvac';
  if (/carpent|framing|general contract|renovat/.test(t)) return 'carpenter';
  // Spellings tradeOf() does not know. They are stored as "carpenter", which it does.
  if (/\bframers?\b|\bremodel|\bjoiners?\b|\bjoinery\b/.test(t)) return 'carpenter';
  if (t === 'general') return 'general';
  return undefined;
}

const TRADE_WORK = { electrical: 'electrical', plumbing: 'plumbing', hvac: 'heating and cooling', carpenter: 'carpentry', general: 'renovation and construction' };

/** What to say the business does, from the words on its own site: a renovator that never mentions carpentry isn't called a carpenter. */
function workLabel(trade, words = []) {
  if (trade !== 'carpenter' || !words.length || words.some((w) => /carpent|fram|millwork|trim|joinery/.test(w))) return TRADE_WORK[trade];
  return 'renovation';
}

// Words that show the business does the trade now. Two different ones are needed.
const TRADE_WORDS = {
  electrical: ['electrical', 'electrician', 'wiring', 'rewiring', 'panel', 'panels', 'lighting', 'generator', 'generators', 'ev charger', 'service upgrade', 'breaker', 'breakers', 'outlets'],
  plumbing: ['plumbing', 'plumber', 'drain', 'drains', 'water heater', 'water heaters', 'sewer', 'backflow', 'pipes', 'piping', 'fixtures', 'sump pump'],
  hvac: ['hvac', 'furnace', 'furnaces', 'heating', 'air conditioning', 'boiler', 'boilers', 'heat pump', 'heat pumps', 'ventilation', 'ductwork', 'cooling', 'refrigeration'],
  carpenter: ['finish carpentry', 'carpentry', 'carpenter', 'carpenters', 'framing', 'framer', 'framers', 'renovation', 'renovations', 'remodelling', 'remodeling', 'joinery', 'millwork', 'trim', 'baseboards', 'basement', 'basements', 'decks', 'additions', 'stairs', 'drywall', 'custom homes'],
};
// Decks, stairs and drywall alone don't make a carpenter: one of the words must be the trade itself
const CARPENTER_CORE = /carpent|fram|renovation|remodel|joinery/;

/** The different trade words a site uses ("panel" and "panels" count once). Empty when a carpenter page never names the trade. */
function tradeWords(text, trade) {
  const lower = String(text || '').toLowerCase();
  const found = (TRADE_WORDS[trade] ?? []).filter((w) => new RegExp(`\\b${w.replace(/ /g, '\\s+')}\\b`).test(lower));
  const words = found.filter((w) => !(w.endsWith('s') && found.includes(w.slice(0, -1))) && !(w === 'carpentry' && found.includes('finish carpentry')));
  return trade === 'carpenter' && !words.some((w) => CARPENTER_CORE.test(w)) ? [] : words;
}

module.exports = { CORE_TRADES, TRADE_WORK, normalizeTrade, tradeWords, workLabel };
