// Opt-in template-clone prototype for the PGlite test database.
//
// `bootDb` (tests/helpers/db.ts) replays the Supabase stub plus every
// migration on every call. This helper instead migrates ONCE, snapshots the
// resulting PGDATA directory with PGlite's `dumpDataDir('none')`, and boots
// each test database by loading that snapshot (`PGlite.create({ loadDataDir })`).
// Every load is a fresh in-memory filesystem, so mutations in one clone
// cannot leak into another clone or into later clones from the same snapshot
// (proven in tests/db-template.test.ts). See docs/test-db-template.md for
// measured timings and the adoption plan.
//
// This is a prototype: nothing imports it yet, and `bootDb` behaviour is
// unchanged. Two ways to get the snapshot, in priority order:
//
//   1. A prebuilt snapshot file (`snapshotPath` option, or the
//      SCOPE_IRON_TEST_DB_SNAPSHOT env var), written once by
//      `writeTemplateSnapshot()` — e.g. from a future vitest globalSetup, so
//      the one migration replay is shared across test files/workers. The
//      file's manifest hash must match the current stub + migrations or
//      loading throws: a stale snapshot must never silently test an old
//      schema.
//   2. An in-process build on first use, cached for the life of the worker.
//      This only helps files that boot more than once; a single-boot file
//      pays replay + dump + load and gains nothing.
//
// Calls that pass `baselineSql` or `include` (upgrade / partial-migration
// tests) always fall back to the exact `bootDb` replay: a full-schema
// snapshot cannot stand in for those.
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  bootDb,
  migrationFiles,
  readMigration,
  SUPABASE_STUB,
  type BootOptions,
  type TestDb,
  type TestUser,
} from './db';

export interface TemplateBootOptions extends BootOptions {
  /** Prebuilt snapshot written by writeTemplateSnapshot(). Defaults to $SCOPE_IRON_TEST_DB_SNAPSHOT. */
  snapshotPath?: string;
}

export interface TemplateStats {
  /** Times the stub + migrations were replayed to build a snapshot in this process. */
  builds: number;
  /** Times a database was booted by loading a snapshot. */
  loads: number;
  /** Times bootDbFromTemplate fell back to the bootDb replay (baselineSql/include). */
  fallbacks: number;
  /** Where the cached snapshot came from, once one exists. */
  source: 'built' | 'snapshot-file' | null;
  /** Size of the cached snapshot in bytes, once one exists. */
  snapshotBytes: number | null;
  /** Wall time of the in-process replay that built the snapshot, when built here. */
  buildMs: number | null;
  /** Wall time of dumpDataDir, when built here. */
  dumpMs: number | null;
  /** Wall time of the most recent snapshot load (PGlite.create with loadDataDir). */
  lastLoadMs: number | null;
}

const stats: TemplateStats = {
  builds: 0,
  loads: 0,
  fallbacks: 0,
  source: null,
  snapshotBytes: null,
  buildMs: null,
  dumpMs: null,
  lastLoadMs: null,
};

export const templateStats = (): TemplateStats => ({ ...stats });

let cachedHash: string | null = null;

/**
 * Hash of everything baked into a snapshot: the Supabase stub and every
 * migration's filename and contents, in replay order. A snapshot whose
 * manifest hash differs from this was built from different inputs and must
 * not be loaded.
 */
export function templateSourceHash(): string {
  if (cachedHash) return cachedHash;
  const hash = createHash('sha256');
  hash.update(SUPABASE_STUB);
  for (const file of migrationFiles()) {
    hash.update('\0');
    hash.update(file);
    hash.update('\0');
    hash.update(readMigration(file));
  }
  cachedHash = hash.digest('hex');
  return cachedHash;
}

interface SnapshotManifest {
  version: 1;
  hash: string;
  migrations: string[];
  bytes: number;
}

let cachedSnapshot: Promise<Blob> | null = null;
let cachedSnapshotKey: string | null = null;

/** Drop the cached snapshot (and stats). For this helper's own tests/benchmarks, not normal suites. */
export function resetTemplateCache(): void {
  cachedSnapshot = null;
  cachedSnapshotKey = null;
  stats.builds = 0;
  stats.loads = 0;
  stats.fallbacks = 0;
  stats.source = null;
  stats.snapshotBytes = null;
  stats.buildMs = null;
  stats.dumpMs = null;
  stats.lastLoadMs = null;
}

async function buildSnapshot(): Promise<Blob> {
  const buildStart = performance.now();
  const pg = await PGlite.create();
  try {
    await pg.exec(SUPABASE_STUB);
    for (const file of migrationFiles()) await pg.exec(readMigration(file));
    stats.buildMs = Math.round(performance.now() - buildStart);
    const dumpStart = performance.now();
    // 'none' loads fastest and dumps fastest; gzip is ~8x smaller on disk
    // but slower both ways (measured in docs/test-db-template.md).
    const blob = await pg.dumpDataDir('none');
    stats.dumpMs = Math.round(performance.now() - dumpStart);
    stats.builds += 1;
    stats.source = 'built';
    stats.snapshotBytes = blob.size;
    return blob;
  } finally {
    // The snapshot is self-contained; the template instance is not kept
    // alive, so a worker retains only the snapshot bytes between boots.
    await pg.close();
  }
}

function readSnapshotFile(path: string): Blob {
  const manifestPath = `${path}.json`;
  if (!existsSync(path) || !existsSync(manifestPath)) {
    throw new Error(
      `Test DB snapshot not found: expected ${path} and ${manifestPath} ` +
        `(write them with writeTemplateSnapshot() from tests/helpers/db-template.ts)`,
    );
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as SnapshotManifest;
  if (manifest.version !== 1) {
    throw new Error(`Test DB snapshot ${path} has unsupported manifest version ${String(manifest.version)}`);
  }
  const current = templateSourceHash();
  if (manifest.hash !== current) {
    throw new Error(
      `Test DB snapshot ${path} is stale: built from stub+migrations hash ${manifest.hash}, ` +
        `current hash is ${current}. Rebuild it with writeTemplateSnapshot(); refusing to test an old schema.`,
    );
  }
  const bytes = readFileSync(path);
  stats.source = 'snapshot-file';
  stats.snapshotBytes = bytes.byteLength;
  return new Blob([bytes], { type: 'application/x-tar' });
}

function getSnapshot(snapshotPath?: string): Promise<Blob> {
  const path = snapshotPath ?? process.env.SCOPE_IRON_TEST_DB_SNAPSHOT;
  const key = path ? `file:${path}` : 'built';
  if (!cachedSnapshot || cachedSnapshotKey !== key) {
    cachedSnapshotKey = key;
    cachedSnapshot = (path ? Promise.resolve().then(() => readSnapshotFile(path)) : buildSnapshot()).catch((e) => {
      // Never cache a failure: the next caller retries from scratch.
      if (cachedSnapshotKey === key) {
        cachedSnapshot = null;
        cachedSnapshotKey = null;
      }
      throw e;
    });
  }
  return cachedSnapshot;
}

/**
 * Build the snapshot once and write it (plus a `<path>.json` manifest) for
 * other processes/workers to load via `snapshotPath` or
 * $SCOPE_IRON_TEST_DB_SNAPSHOT. Intended for a future vitest globalSetup;
 * the snapshot is ~46 MB uncompressed, so write it to a temp directory,
 * never into the repo.
 */
export async function writeTemplateSnapshot(path: string): Promise<{
  path: string;
  manifestPath: string;
  hash: string;
  bytes: number;
  migrations: number;
  buildMs: number | null;
  dumpMs: number | null;
}> {
  const blob = await getSnapshot();
  const bytes = Buffer.from(await blob.arrayBuffer());
  const manifest: SnapshotManifest = {
    version: 1,
    hash: templateSourceHash(),
    migrations: migrationFiles(),
    bytes: bytes.byteLength,
  };
  writeFileSync(path, bytes);
  writeFileSync(`${path}.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  return {
    path,
    manifestPath: `${path}.json`,
    hash: manifest.hash,
    bytes: bytes.byteLength,
    migrations: manifest.migrations.length,
    buildMs: stats.buildMs,
    dumpMs: stats.dumpMs,
  };
}

/**
 * Drop-in alternative to `bootDb` for the default (full-schema) case:
 * `const t = await bootDbFromTemplate({ owner: { id, email } })`.
 * Each call is a fresh, isolated database loaded from the migrated snapshot.
 * `baselineSql`/`include` calls fall back to the exact `bootDb` replay.
 */
export async function bootDbFromTemplate<U extends string>(
  users: Record<U, TestUser>,
  options: TemplateBootOptions = {},
): Promise<TestDb<U>> {
  if (options.baselineSql !== undefined || options.include !== undefined) {
    stats.fallbacks += 1;
    return bootDb(users, options);
  }
  const blob = await getSnapshot(options.snapshotPath);
  const loadStart = performance.now();
  const pg = await PGlite.create({ loadDataDir: blob });
  stats.lastLoadMs = Math.round(performance.now() - loadStart);
  stats.loads += 1;
  for (const u of Object.values(users) as TestUser[]) {
    await pg.query('insert into auth.users (id, email) values ($1, $2)', [u.id, u.email]);
  }
  return wrapTestDb(pg, users);
}

// The TestDb wrapper below mirrors bootDb's in tests/helpers/db.ts, which
// does not export it. Keep the two in step; tests/db-template.test.ts
// exercises every method against a cloned database. Adoption step 1 in
// docs/test-db-template.md extracts a shared wrapTestDb into db.ts and
// deletes this copy.
function wrapTestDb<U extends string>(pg: PGlite, users: Record<U, TestUser>): TestDb<U> {
  const clearClaims = () =>
    pg.query(`select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false)`);

  async function as<T = Record<string, unknown>>(who: U | null, sql: string, params: unknown[] = []): Promise<T[]> {
    await pg.exec('reset role');
    if (who) {
      const u = users[who];
      await pg.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [
        u.id,
        JSON.stringify({ sub: u.id, email: u.email }),
      ]);
      await pg.exec('set role authenticated');
    } else {
      await clearClaims();
      await pg.exec('set role anon');
    }
    try {
      return (await pg.query<T>(sql, params)).rows;
    } finally {
      await pg.exec('reset role');
    }
  }

  async function asService<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await pg.exec('reset role');
    await clearClaims();
    await pg.exec('set role service_role');
    try {
      return (await pg.query<T>(sql, params)).rows;
    } finally {
      await pg.exec('reset role');
    }
  }

  async function asSystem<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await pg.exec('reset role');
    await clearClaims();
    return (await pg.query<T>(sql, params)).rows;
  }

  async function fails(who: U | null, sql: string, params: unknown[] = []): Promise<string> {
    try {
      await as(who, sql, params);
    } catch (e) {
      return (e as Error).message;
    }
    throw new Error(`Expected failure: ${sql}`);
  }

  async function createCompany(owner: U, name: string, province = 'SK'): Promise<string> {
    const [row] = await as<{ id: string }>(owner, 'select public.create_company($1, $2, $3) as id', [name, province, owner]);
    return row.id;
  }

  async function join(inviter: U, member: U, role: string, fullName: string = member): Promise<void> {
    await as(inviter, 'insert into public.invitations (company_id, email, role) values (public.user_company_id(), $1, $2)', [
      users[member].email,
      role,
    ]);
    const [inv] = await as<{ token: string }>(member, 'select token from public.pending_invitations()');
    await as(member, 'select public.accept_invitation($1, $2)', [inv.token, fullName]);
  }

  async function setLapsed(companyId: string, lapsed: boolean): Promise<void> {
    await asSystem(
      `update public.companies set subscription_status = 'trialing', trial_ends_at = now() + ($1 || ' days')::interval where id = $2`,
      [lapsed ? '-1' : '7', companyId],
    );
  }

  return { pg, as, asService, asSystem, fails, createCompany, join, setLapsed };
}
