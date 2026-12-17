// Words and logos from real customers. Empty until there are some. Nothing about customers shows on the site
// while this list is empty, and an entry without written permission is never shown.

export interface Testimonial {
  quote: string;
  name: string;
  company: string;
  /** Town and province, such as "Regina, SK". */
  place: string;
  trade: string;
  /** Path under /public, only if the permission covers the logo. */
  logo?: string;
  /** Where the written yes is kept and when it was given. Required, so nobody is quoted by accident. */
  permission: { given: string; kept: string };
}

export const TESTIMONIALS: readonly Testimonial[] = [];

export const showable = (list: readonly Testimonial[]) => list.filter((t) => t.quote.trim() && t.name.trim() && t.company.trim() && /^\d{4}-\d{2}-\d{2}$/.test(t.permission?.given ?? '') && t.permission.kept.trim());
