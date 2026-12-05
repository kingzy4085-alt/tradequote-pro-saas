import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SUPABASE_STUB } from './helpers/db';

const DROP_POLICY = readFileSync('supabase/migrations/20261203220000_drop_broad_estimates_policy.sql', 'utf8');
const SAVE_ESTIMATE = readFileSync('supabase/migrations/20261203221000_save_canonical_estimate.sql', 'utf8');
const CANONICAL_PORTAL = readFileSync('supabase/migrations/20261203222000_canonical_proposal_portal.sql', 'utf8');

const HEADER_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_A = '22222222-2222-4222-8222-222222222222';
const COMPANY_B = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';

describe('canonical estimate migrations on the production legacy/canonical split', () => {
  it('removes only the broad policy from bigint estimates and saves UUID headers/lines atomically', async () => {
    const db = await PGlite.create();
    try {
      await db.exec(SUPABASE_STUB);
      await db.exec(`
        create table public.estimates (id bigint primary key generated always as identity, title text);
        alter table public.estimates enable row level security;
        create policy estimates_all_auth on public.estimates for all to authenticated using (true) with check (true);
        create policy estimates_tenant_select on public.estimates for select to authenticated using (id > 0);

        create table public.estimate_headers (
          id uuid primary key,
          company_id uuid not null,
          status text not null,
          title text not null,
          scope text,
          terms text,
          tax_pct numeric not null default 0
        );
        create table public.estimate_lines (
          id uuid primary key default gen_random_uuid(),
          company_id uuid not null,
          estimate_id uuid not null references public.estimate_headers(id),
          position integer not null,
          item_type text not null,
          description text not null,
          unit text not null,
          quantity numeric not null,
          unit_cost numeric not null,
          markup numeric not null,
          total numeric not null,
          group_label text,
          is_optional boolean not null default false,
          material_id uuid
        );

        create table public.proposals (id uuid primary key);
        create table public.companies (
          id uuid primary key,
          name text not null,
          contact text,
          phone text,
          email text,
          address text,
          tax_number text,
          default_terms text
        );
        create table public.proposal_headers (
          id uuid primary key,
          company_id uuid not null,
          customer_id uuid,
          title text not null,
          client_name text,
          client_address text,
          scope text,
          terms text,
          status text not null default 'pending',
          subtotal numeric not null,
          tax numeric not null,
          total numeric not null,
          tax_pct numeric not null default 0,
          tax2_pct numeric not null default 0,
          valid_until date,
          created_at timestamptz not null default now()
        );
        create table public.proposal_lines (
          id uuid primary key default gen_random_uuid(),
          company_id uuid not null,
          proposal_id uuid not null references public.proposal_headers(id) on delete cascade,
          position integer not null,
          description text not null,
          unit text not null,
          quantity numeric not null,
          unit_cost numeric not null,
          markup numeric not null,
          total numeric not null,
          is_optional boolean not null default false,
          selected boolean not null default false
        );
        create table public.proposal_shares (
          id uuid primary key default gen_random_uuid(),
          company_id uuid not null,
          proposal_id uuid not null references public.proposals(id) on delete cascade,
          token_hash text not null unique,
          created_by uuid,
          created_at timestamptz not null default now(),
          expires_at timestamptz not null,
          revoked_at timestamptz,
          first_viewed_at timestamptz,
          decided_at timestamptz,
          decision text,
          signer_name text,
          signature text,
          decline_reason text,
          decided_ip text,
          decided_agent text
        );
        alter table public.proposal_shares enable row level security;
        grant select on public.proposal_shares to authenticated;

        create table public.company_users (company_id uuid, role text, email text, created_at timestamptz default now(), user_id uuid);
        create table public.email_unsubscribes (email text, scope text);
        create function public.user_rank() returns integer language sql stable set search_path = '' as $$ select 5 $$;
        create function public.company_can_write() returns boolean language sql stable set search_path = '' as $$ select true $$;
        create function public.user_company_id() returns uuid language sql stable set search_path = '' as $$ select '22222222-2222-4222-8222-222222222222'::uuid $$;
        create policy proposal_shares_tenant_select on public.proposal_shares for select to authenticated
          using (company_id = public.user_company_id());
        create function public.proposal_share_state(s public.proposal_shares, p_status text)
          returns text language sql stable set search_path = '' as $$
            select case
              when s.decision is not null then s.decision
              when s.revoked_at is not null or s.expires_at <= now() or p_status <> 'Sent' then 'closed'
              else 'open'
            end
          $$;
        create function public.portal_view(p_token_hash text) returns jsonb language sql security definer set search_path = '' as $$ select '{"legacy":true}'::jsonb $$;
        create function public.portal_decide(p_token_hash text, p_decision text, p_name text, p_signature text, p_reason text, p_ip text, p_agent text)
          returns text language sql security definer set search_path = '' as $$ select p_decision $$;
        create function public.portal_notice(p_token_hash text) returns jsonb language sql security definer set search_path = '' as $$ select null::jsonb $$;
      `);

      await db.exec(DROP_POLICY);
      const policies = await db.query<{ policyname: string }>(
        `select policyname from pg_policies where schemaname = 'public' and tablename = 'estimates' order by policyname`
      );
      expect(policies.rows.map((row) => row.policyname)).toEqual(['estimates_tenant_select']);

      await db.exec(SAVE_ESTIMATE);
      await db.exec(CANONICAL_PORTAL);
      await db.exec(DROP_POLICY);
      await db.exec(SAVE_ESTIMATE);
      await db.exec(CANONICAL_PORTAL);
      await db.query(
        `insert into public.estimate_headers(id, company_id, status, title, scope) values ($1, $2, 'draft', 'Before', 'Old scope')`,
        [HEADER_ID, COMPANY_A]
      );
      await db.query(
        `insert into public.estimate_lines(company_id, estimate_id, position, item_type, description, unit, quantity, unit_cost, markup, total)
         values ($1, $2, 0, 'material', 'Old line', 'ea', 1, 10, 0, 10)`,
        [COMPANY_A, HEADER_ID]
      );
      await db.query(
        `select public.save_estimate($1, $2::jsonb, $3::jsonb)`,
        [
          HEADER_ID,
          JSON.stringify({ title: 'After', scope: 'Replace feeder', terms: 'Net 30', tax_pct: 5 }),
          JSON.stringify([{
            position: 0,
            item_type: 'material',
            description: 'New line',
            unit: 'ea',
            quantity: 2,
            unit_cost: 50,
            markup: 10,
            total: 110,
            is_optional: false,
          }]),
        ]
      );

      const result = await db.query<{ title: string; scope: string; description: string; lines: number }>(
        `select h.title, h.scope, l.description,
          (select count(*)::int from public.estimate_lines where estimate_id = h.id) as lines
         from public.estimate_headers h join public.estimate_lines l on l.estimate_id = h.id
         where h.id = $1`,
        [HEADER_ID]
      );
      expect(result.rows).toEqual([{ title: 'After', scope: 'Replace feeder', description: 'New line', lines: 1 }]);
      const legacy = await db.query<{ data_type: string }>(
        `select data_type from information_schema.columns where table_schema='public' and table_name='estimates' and column_name='id'`
      );
      expect(legacy.rows[0].data_type).toBe('bigint');

      await db.query(`insert into public.companies(id, name, email) values ($1, 'Alpha', 'owner@alpha.test'), ($2, 'Bravo', 'owner@bravo.test')`, [COMPANY_A, COMPANY_B]);
      await db.query(`
        insert into public.proposal_headers(id, company_id, title, client_name, client_address, scope, terms, subtotal, tax, total, tax_pct)
        values ($1, $2, 'UUID quote', 'Customer', '1 Plant Road', 'Replace feeder', 'Net 30', 100, 5, 105, 5),
               ($3, $4, 'Other tenant quote', 'Other customer', '2 Plant Road', 'Unrelated', null, 200, 10, 210, 5)
      `, [HEADER_ID, COMPANY_A, '55555555-5555-4555-8555-555555555555', COMPANY_B]);
      await db.query(`
        insert into public.proposal_lines(company_id, proposal_id, position, description, unit, quantity, unit_cost, markup, total)
        values ($1, $2, 0, 'Feeder work', 'lot', 1, 80, 25, 100)
      `, [COMPANY_A, HEADER_ID]);
      await db.query(`insert into auth.users(id, email) values ($1, 'owner@alpha.test')`, [USER_ID]);
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [USER_ID]);
      await db.exec('set role authenticated');
      try {
        const canonicalToken = 'a'.repeat(64);
        await db.query(`select public.create_proposal_header_share($1, $2)`, [HEADER_ID, canonicalToken]);
        await expect(db.query(
          `select public.create_proposal_header_share($1, $2)`,
          ['55555555-5555-4555-8555-555555555555', 'b'.repeat(64)]
        )).rejects.toThrow(/Proposal not found/);
        const visibleShares = await db.query<{ company_id: string }>(`select company_id from public.proposal_shares`);
        expect(visibleShares.rows).toEqual([{ company_id: COMPANY_A }]);
      } finally {
        await db.exec('reset role');
        await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
      }

      const portal = await db.query<{ view: { state: string; proposal: { title: string }; lines: { description: string; amount: number }[] } }>(
        `select public.portal_view($1) as view`,
        ['a'.repeat(64)]
      );
      expect(portal.rows[0].view).toMatchObject({
        state: 'open',
        proposal: { title: 'UUID quote', client_name: 'Customer', client_address: '1 Plant Road', total_amount: 105 },
        lines: [{ description: 'Feeder work', amount: 100 }],
      });
      await db.query(
        `select public.portal_decide($1, 'accepted', 'Dana Smith', 'data:image/png;base64,iVBORw0KGgo=', null, '203.0.113.1', 'PGlite')`,
        ['a'.repeat(64)]
      );
      const accepted = await db.query<{ status: string }>(`select status from public.proposal_headers where id = $1`, [HEADER_ID]);
      expect(accepted.rows[0].status).toBe('accepted');
      const notice = await db.query<{ data: { proposal_id: string; decision: string } }>(
        `select public.portal_notice($1) as data`,
        ['a'.repeat(64)]
      );
      expect(notice.rows[0].data).toMatchObject({ proposal_id: HEADER_ID, decision: 'accepted' });

      const legacyId = '66666666-6666-4666-8666-666666666666';
      await db.query(`insert into public.proposals(id) values ($1)`, [legacyId]);
      await db.query(
        `insert into public.proposal_shares(company_id, proposal_id, token_hash, expires_at) values ($1, $2, $3, now() + interval '1 day')`,
        [COMPANY_A, legacyId, 'c'.repeat(64)]
      );
      const legacyPortal = await db.query<{ data: unknown }>(`select public.portal_view($1) as data`, ['c'.repeat(64)]);
      expect(legacyPortal.rows[0].data).toEqual({ legacy: true });
    } finally {
      await db.close();
    }
  });
});
