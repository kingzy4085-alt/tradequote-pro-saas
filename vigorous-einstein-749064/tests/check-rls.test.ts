import { describe, expect, it } from 'vitest';
import { blankComments, checkMigrations, loadMigrations, type Migration } from '../scripts/check-rls.ts';

const one = (sql: string): Migration[] => [{ file: '29991231000000_probe.sql', sql }];
const rules = (sql: string) => checkMigrations(one(sql)).map((f) => `${f.level}:${f.rule}`);

describe('check-rls on the real migrations', () => {
  const migrations = loadMigrations();

  it('finds no errors', () => {
    expect(checkMigrations(migrations).filter((f) => f.level === 'error')).toEqual([]);
  });

  it('actually sees the tables and security definer functions it is checking', () => {
    const sql = migrations.map((m) => blankComments(m.sql)).join('\n');
    expect((sql.match(/create\s+table/gi) ?? []).length).toBeGreaterThan(40);
    expect((sql.match(/enable\s+row\s+level\s+security/gi) ?? []).length).toBeGreaterThan(40);
    expect((sql.match(/security\s+definer/gi) ?? []).length).toBeGreaterThan(10);
  });
});

describe('check-rls rules', () => {
  it('flags a table that never enables RLS', () => {
    expect(rules('create table public.leaky (id int);')).toEqual(['error:rls-missing']);
  });

  it('accepts a table secured in a later migration', () => {
    const findings = checkMigrations([
      { file: '1_a.sql', sql: 'create table if not exists public.t (id int);' },
      { file: '2_b.sql', sql: 'alter table public.t enable row level security;' },
    ]);
    expect(findings).toEqual([]);
  });

  it('flags turning RLS off', () => {
    expect(rules('alter table public.crm disable row level security;')).toContain('error:rls-disabled');
  });

  it('flags a security definer function without a pinned search_path, wherever the options sit', () => {
    expect(rules('create function public.f() returns int language sql security definer as $$ select 1 $$;')).toEqual(['error:definer-search-path']);
    expect(rules("create function public.f() returns int as $$ select 1 $$ language sql security definer set search_path = '';")).toEqual([]);
    expect(rules("create or replace function public.f() returns int language sql security definer set search_path = '' as $body$ select 1 $body$;")).toEqual([]);
  });

  it('ignores security definer written inside a function body', () => {
    expect(rules("create function public.f() returns text language sql as $$ select 'security definer' $$;")).toEqual([]);
  });

  it('flags grants and policies that reach anonymous visitors', () => {
    expect(rules('grant select on public.estimates to anon;')).toEqual(['error:grant-anon']);
    expect(rules('grant execute on function public.f() to public;')).toEqual(['error:grant-anon']);
    expect(rules('grant select on public.estimates to authenticated;')).toEqual([]);
    expect(rules('create policy p on public.crm for select to anon using (company_id = public.user_company_id());')).toContain('error:policy-anon');
  });

  it('flags a policy of (true)', () => {
    expect(rules('create policy p on public.crm for select to authenticated using (true);')).toEqual(['error:policy-true']);
    expect(rules('create policy p on public.crm for insert to authenticated with check ( true );')).toEqual(['error:policy-true']);
  });

  it('warns on destructive statements without failing', () => {
    expect(rules('drop table if exists public.old_stuff;')).toEqual(['warning:destructive']);
    expect(rules('alter table public.crm drop column notes;')).toEqual(['warning:destructive']);
    expect(rules('revoke truncate on table public.crm from authenticated;')).toEqual([]);
  });

  it('honours an rls-ok comment with a reason, and ignores commented-out SQL', () => {
    expect(rules('-- rls-ok: lookup table of public holidays, no tenant data\ngrant select on public.holidays to anon;')).toEqual([]);
    expect(rules('grant select on public.holidays to anon; -- rls-ok: public holiday list')).toEqual([]);
    expect(rules('grant select on public.holidays to anon; -- rls-ok:')).toEqual(['error:grant-anon']);
    expect(rules('-- alter table public.crm disable row level security;')).toEqual([]);
  });
});
