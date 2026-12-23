// Directory/listing copy truth guard (lane AQ, 2026-12-20).
// LAUNCH_LISTINGS.md + docs/directory-listings.md are paste-ready submission
// copy, so stale pricing/trial/trades or a banned claim here becomes a public
// claim the moment Kyle approves a submission. Docs only: nothing submits.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const launch = readFileSync('LAUNCH_LISTINGS.md', 'utf8');
const pack = readFileSync('docs/directory-listings.md', 'utf8');
const both = `${launch}\n${pack}`;

// Paste-ready copy lives between COPY markers; guard it hardest.
const copyBlocks = [...pack.matchAll(/<!-- COPY:START [^>]+ -->([\s\S]*?)<!-- COPY:END [^>]+ -->/g)].map(
  (m) => m[1],
);
const copy = copyBlocks.join('\n');

describe('directory copy truth', () => {
  it('has one copy block per directory type', () => {
    expect(copyBlocks).toHaveLength(3);
    for (const block of copyBlocks) {
      expect(block).toContain('Scope Iron Pro');
      expect(block).toContain('$299 CAD/month');
      expect(block).toContain('whole crew');
      expect(block).toContain('7-day free trial');
      expect(block).toContain('no credit card');
      expect(block).toContain('support@scopeiron.ca');
      expect(block).toContain('scopeiron.ca');
    }
  });

  it('names exactly the four core trades and SK/AB-first geography in copy', () => {
    for (const block of copyBlocks) {
      const lower = block.toLowerCase();
      for (const trade of ['electrical', 'plumbing', 'hvac', 'carpenter']) {
        // carpentry wording is acceptable for the general carpenter trade
        expect(lower.includes(trade) || (trade === 'carpenter' && lower.includes('carpentry'))).toBe(true);
      }
      expect(block).toContain('Saskatchewan');
      expect(block).toContain('Alberta');
      expect(block).toContain('Canada-wide');
    }
  });

  it('keeps labelled taglines/short descriptions within their stated limits', () => {
    for (const line of pack.split('\n')) {
      const m = line.match(/^(?:Tagline|Short description) \((\d+)-character limit\): (.*)$/);
      if (m) expect(m[2].length).toBeLessThanOrEqual(Number(m[1]));
    }
  });

  it('dates calculator reference pricing instead of implying live prices', () => {
    for (const block of copyBlocks) {
      expect(block.toLowerCase()).toContain('reference price');
      expect(block.toLowerCase()).toMatch(/source and date|labelled with/);
    }
    expect(copy.toLowerCase()).not.toMatch(/live (supplier )?pric|real-time pric|current supplier price/);
  });

  it('marks founding year and seat terms as Kyle-confirm, never guessed', () => {
    expect(both).toMatch(/founding year/i);
    expect(both).toMatch(/seat terms/i);
    expect(both).toContain('Kyle-confirm');
    // No invented founding year or seat count in paste-ready copy.
    expect(copy).not.toMatch(/founded in \d{4}|since \d{4}|\b\d+\s*(seats?|users?)\b/i);
    expect(copy.toLowerCase()).not.toContain('unlimited');
  });

  it('gates every submission behind Kyle exact approval', () => {
    expect(launch).toMatch(/exact approval/i);
    expect(launch).toMatch(/submission checklist/i);
    expect(pack).toMatch(/exact approval/i);
  });
});

describe('directory copy banned claims and contact', () => {
  it('never adds a tax qualifier, stale trial, or placeholder pricing', () => {
    expect(both.toLowerCase()).not.toMatch(/plus tax|\+ ?tax|taxes extra/);
    expect(both).not.toMatch(/14-day|14 day free|30-day free trial/);
    expect(both.toLowerCase()).not.toMatch(/free forever|price (tbd|to be decided)|\[price\]/);
    // Any dollar figure in copy is the one true price.
    for (const amount of copy.match(/\$\d[\d,]*/g) ?? []) expect(amount).toBe('$299');
  });

  it('makes no guaranteed, superiority, or social-proof claims in copy', () => {
    const lower = copy.toLowerCase();
    expect(lower).not.toMatch(
      /guarantee|#1\b|number one|best-in-class|world-class|industry-leading|trusted by|join \d|save \d+%|\d+(\.\d)?\s*(\/5|stars?\b)|award-winning|revolutionary/,
    );
    // No invented testimonial quote attributed to a person/company.
    expect(copy).not.toMatch(/"[^"]{20,}"\s*[-—]\s*[A-Z]/);
    expect(lower).not.toMatch(/\b\d[\d,]*\+?\s*(customers|contractors|companies|crews)\s+(use|trust|rely)/);
  });

  it('publishes only support@scopeiron.ca and no phone number', () => {
    const emails = both.match(/[\w.+-]+@[\w-]+\.[\w]+(?:\.[\w]+)*/g) ?? [];
    expect(emails.length).toBeGreaterThan(0);
    for (const email of emails) expect(email).toBe('support@scopeiron.ca');
    // North-American phone pattern (also catches 1-800 style numbers).
    expect(both).not.toMatch(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/);
    expect(copy.toLowerCase()).not.toMatch(/call us|book a call|book a demo|schedule a demo/);
  });

  it('drops the stale electrical-only ScopeIron positioning from copy', () => {
    expect(copy).not.toMatch(/\bScopeIron\b/);
    expect(copy.toLowerCase()).not.toMatch(/industrial and electrical|electrical contractors only/);
    expect(both.toLowerCase()).not.toContain('not deployed yet');
  });
});
