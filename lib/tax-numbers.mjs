// Scope Iron's own sales tax numbers, for the subscription it sells. Nothing here touches the tax on a
// customer's estimates or invoices. Plain JavaScript because next.config.js reads it at build time.

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 * @param {RegExp} shape
 * @param {string} example
 */
function read(env, name, shape, example) {
  const value = (env[name] ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (!value) return null;
  // Stop the build: a mistyped number must not quietly leave tax off, or print wrong on an invoice
  if (!shape.test(value)) throw new Error(`${name} must look like ${example}`);
  return value;
}

/**
 * The numbers the owner has been issued so far, or null for each one still to come.
 * @param {Record<string, string | undefined>} env
 */
export function ownTaxNumbers(env) {
  return {
    gstHst: read(env, 'GST_HST_NUMBER', /^\d{9}RT\d{4}$/, '123456789RT0001'),
    skPst: read(env, 'SK_PST_NUMBER', /^\d{7}$/, '1234567'),
  };
}

/**
 * Tax is added to the subscription once there is a number to collect it under. Until then, never.
 * @param {Record<string, string | undefined>} env
 */
export function salesTaxLive(env) {
  const { gstHst, skPst } = ownTaxNumbers(env);
  return !!(gstHst || skPst);
}
