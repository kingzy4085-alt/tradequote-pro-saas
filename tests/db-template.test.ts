// Prototype proof for tests/helpers/db-template.ts: a migrated-once PGlite
// snapshot boots isolated full-schema databases without replaying every
// migration per boot. Nothing else imports the helper yet; bootDb is
// unchanged. Timings and the adoption plan live in docs/test-db-template.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BASELINE_FILE, migrationFiles, type TestDb } from './helpers/db';
import {
  bootDbFromTemplate,
  resetTemplateCache,
  templateSourceHash,
  templateStats,
  writeTemplateSnapshot,
} from './helpers/db-template';

const users = {
  owner: { id: '00000000-0000-4000-8000-0000000000a1', email: 'owner@template.ca' },
  elec: { id: '00000000-0000-4000-8000-0000000000a2', email: 'sparky@template.ca' },
  stranger: { id: '00000000-0000-4000-8000-0000000000a3', email: 'nobody@nowhere.ca' },
};
type U = keyof typeof users;

const BOOT_TIMEOUT = 180_000; // first boot also pays the one migration replay + dump
const CLONE_TIMEOUT = 60_000;

let tmp: string;

beforeAll(() => {
  // Deterministic source: this file proves the in-process build first, then
  // the snapshot-file path explicitly. A future globalSetup env var must not
  // change what is being proven here.
  delete process.env.SCOPE_IRON_TEST_DB_SNAPSHOT;
  resetTemplateCache();
  tmp = mkdtempSync(join(tmpdir(), 'scope-iron-testdb-'));
});

afterAll(() => {
  resetTemplateCache();
  rmSync(tmp, { recursive: true, force: true });
});

describe('template-clone test database', () => {
  it(
    'boots the full migrated schema with the TestDb wrapper working',
    async () => {
      const t: TestDb<U> = await bootDbFromTemplate(users);
      try {
        // Full schema, not a subset: a table from a late migration exists,
        // and the stub's roles survived the snapshot.
        const tables = await t.asSystem<{ n: number }>(
          "select count(*)::int as n from information_schema.tables where table_schema = 'public'",
        );
        expect(tables[0].n).toBeGreaterThan(50);
        expect(
          await t.asSystem("select to_regclass('public.outreach_send_log') as r"),
        ).toEqual([{ r: 'outreach_send_log' }]);
        const roles = await t.asSystem<{ rolname: string }>(
          "select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') order by rolname",
        );
        expect(roles.map((r) => r.rolname)).toEqual(['anon', 'authenticated', 'service_role']);

        // Wrapper parity with bootDb: company creation, invite/join, RLS
        // visibility, expected failures, service role, lapse toggling.
        const companyId = await t.createCompany('owner', 'Template Electric');
        await t.join('owner', 'elec', 'electrician', 'Sam Sparky');
        await t.as('owner', "insert into public.estimates (title, status) values ('Template bid', 'Draft')");
        expect((await t.as<{ title: string }>('owner', 'select title from public.estimates')).map((r) => r.title)).toEqual([
          'Template bid',
        ]);
        expect(await t.as('stranger', 'select title from public.estimates')).toEqual([]);
        expect(await t.fails('owner', "select public.create_company('Second Co', 'SK', 'owner')")).toMatch(
          /already belong to a company/,
        );
        expect(
          (await t.asService<{ name: string }>('select name from public.companies')).map((r) => r.name),
        ).toEqual(['Template Electric']);
        await t.setLapsed(companyId, true);
        const [lapsed] = await t.asSystem<{ past: boolean }>(
          'select trial_ends_at < now() as past from public.companies where id = $1',
          [companyId],
        );
        expect(lapsed.past).toBe(true);

        const stats = templateStats();
        expect(stats.builds).toBe(1);
        expect(stats.loads).toBe(1);
        expect(stats.source).toBe('built');
        expect(stats.snapshotBytes).toBeGreaterThan(0);
        console.log(
          `[db-template] migrations=${migrationFiles().length} buildMs=${stats.buildMs} ` +
            `dumpMs=${stats.dumpMs} loadMs=${stats.lastLoadMs} snapshotBytes=${stats.snapshotBytes}`,
        );
      } finally {
        await t.pg.close();
      }
    },
    BOOT_TIMEOUT,
  );

  it(
    'mutations in one clone never leak into later or concurrent clones',
    async () => {
      const a = await bootDbFromTemplate(users);
      try {
        await a.createCompany('owner', 'Clone A Electric');
        await a.asSystem('create table public.template_leak_probe (x int)');
        await a.asSystem('insert into public.template_leak_probe values (1)');
        await a.asSystem("insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000ff', 'extra@template.ca')");
        await a.asSystem("update public.companies set name = 'Mutated'");

        // Booted after A's mutations, from the same snapshot: pristine.
        const [b, c] = await Promise.all([bootDbFromTemplate(users), bootDbFromTemplate(users)]);
        try {
          for (const clone of [b, c]) {
            expect(await clone.asSystem('select name from public.companies')).toEqual([]);
            expect(await clone.asSystem("select to_regclass('public.template_leak_probe') as r")).toEqual([{ r: null }]);
            const authUsers = await clone.asSystem<{ email: string }>('select email from auth.users order by email');
            expect(authUsers.map((r) => r.email)).toEqual(['nobody@nowhere.ca', 'owner@template.ca', 'sparky@template.ca']);
            // And each clone is independently writable.
            await clone.createCompany('owner', 'Independent Electric');
            expect((await clone.asService<{ name: string }>('select name from public.companies')).map((r) => r.name)).toEqual([
              'Independent Electric',
            ]);
          }
        } finally {
          await b.pg.close();
          await c.pg.close();
        }

        // Still exactly one migration replay for the whole file so far.
        expect(templateStats().builds).toBe(1);
        expect(templateStats().loads).toBe(4);
      } finally {
        await a.pg.close();
      }
    },
    CLONE_TIMEOUT,
  );

  it(
    'baselineSql/include calls fall back to the exact bootDb replay',
    async () => {
      const t = await bootDbFromTemplate(users, { include: (f) => f === BASELINE_FILE });
      try {
        expect(templateStats().fallbacks).toBe(1);
        // Baseline-only schema: core table present, late-migration table absent.
        expect(await t.asSystem("select to_regclass('public.companies') as r")).toEqual([{ r: 'companies' }]);
        expect(await t.asSystem("select to_regclass('public.outreach_send_log') as r")).toEqual([{ r: null }]);
      } finally {
        await t.pg.close();
      }
    },
    CLONE_TIMEOUT,
  );

  it(
    'a prebuilt snapshot file boots without replaying, and a stale one is refused',
    async () => {
      const snapshotPath = join(tmp, 'test-db.tar');
      const written = await writeTemplateSnapshot(snapshotPath);
      expect(written.hash).toBe(templateSourceHash());
      expect(written.migrations).toBe(migrationFiles().length);
      expect(written.bytes).toBeGreaterThan(0);

      // Fresh process simulation: no cached snapshot, no in-process build.
      resetTemplateCache();
      const t = await bootDbFromTemplate(users, { snapshotPath });
      try {
        const stats = templateStats();
        expect(stats.builds).toBe(0);
        expect(stats.source).toBe('snapshot-file');
        expect(stats.loads).toBe(1);
        console.log(`[db-template] snapshot-file loadMs=${stats.lastLoadMs} bytes=${written.bytes}`);
        await t.createCompany('owner', 'Snapshot Electric');
        expect((await t.asService<{ name: string }>('select name from public.companies')).map((r) => r.name)).toEqual([
          'Snapshot Electric',
        ]);
      } finally {
        await t.pg.close();
      }

      // Tampered/stale manifest: refuse rather than test an old schema.
      const manifest = JSON.parse(readFileSync(`${snapshotPath}.json`, 'utf8')) as { hash: string };
      manifest.hash = '0'.repeat(64);
      writeFileSync(`${snapshotPath}.json`, JSON.stringify(manifest));
      resetTemplateCache();
      await expect(bootDbFromTemplate(users, { snapshotPath })).rejects.toThrow(/stale/);
      await expect(bootDbFromTemplate(users, { snapshotPath: join(tmp, 'missing.tar') })).rejects.toThrow(/not found/);
    },
    CLONE_TIMEOUT,
  );
});
