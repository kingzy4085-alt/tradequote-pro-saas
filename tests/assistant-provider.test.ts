// Quarantine guard: lib/assistant-provider.ts (singular) and
// lib/assistant-system-prompt.ts were dead duplicates — production imports
// lib/assistant-providers.ts (plural) and SYSTEM_PROMPT from lib/assistant.ts.
// They are emptied tombstones because the snapshot push cannot delete files;
// delete them in a cleanup PR and delete this test with them. Until then this
// fails if anyone revives the duplicate or points production at it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('dead assistant duplicates stay quarantined', () => {
  it('tombstones export nothing and name the live module', () => {
    const provider = readFileSync('lib/assistant-provider.ts', 'utf8');
    const prompt = readFileSync('lib/assistant-system-prompt.ts', 'utf8');
    expect(provider).toContain('DEAD DUPLICATE');
    expect(provider).toContain('assistant-providers');
    expect(prompt).toContain('DEAD DUPLICATE');
    for (const src of [provider, prompt]) {
      expect(src).not.toMatch(/export (async )?(function|const|class)/);
      expect(src).not.toContain('{ google_search');
    }
  });

  it('production route imports the plural providers module only', () => {
    const route = readFileSync('app/api/assistant/route.ts', 'utf8');
    expect(route).toContain("from '@/lib/assistant-providers'");
    expect(route).not.toMatch(/from '@\/lib\/assistant-provider'/);
    expect(route).not.toContain('assistant-system-prompt');
  });
});
