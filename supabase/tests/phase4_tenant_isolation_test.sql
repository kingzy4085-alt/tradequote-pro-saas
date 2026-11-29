begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

-- ============================================================
-- PHASE 4 TWO-COMPANY TENANT ISOLATION TEST
--
-- User A -> Company A
-- User B -> Company B
--
-- All synthetic data is removed by ROLLBACK.
-- ============================================================


-- ============================================================
-- 1. CREATE TWO SYNTHETIC AUTH USERS
-- ============================================================

insert into auth.users (id, email)
values
  (
    '11111111-1111-4111-8111-111111111111',
    'phase4-a@example.test'
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    'phase4-b@example.test'
  );


-- ============================================================
-- 2. CREATE COMPANY A AS USER A
-- ============================================================

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","email":"phase4-a@example.test"}';

select public.create_company(
  'Phase 4 Company A',
  'SK',
  'Phase 4 User A'
);


-- ============================================================
-- 3. CREATE COMPANY B AS USER B
-- ============================================================

set local role postgres;

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","email":"phase4-b@example.test"}';

select public.create_company(
  'Phase 4 Company B',
  'SK',
  'Phase 4 User B'
);


-- ============================================================
-- 4. SEED ONE KNOWN PROJECT PER COMPANY
-- ============================================================

set local role postgres;

insert into public.projects (
  id,
  company_id,
  created_by,
  title,
  status
)
select
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  cu.company_id,
  cu.user_id,
  'Company A Project',
  'Active'
from public.company_users cu
where cu.user_id =
  '11111111-1111-4111-8111-111111111111';


insert into public.projects (
  id,
  company_id,
  created_by,
  title,
  status
)
select
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  cu.company_id,
  cu.user_id,
  'Company B Project',
  'Active'
from public.company_users cu
where cu.user_id =
  '22222222-2222-4222-8222-222222222222';


-- Capture Company B's actual tenant ID while running as postgres.
--
-- This is important because User A must not be able to read
-- User B's company_users row through RLS. Test 4 needs the actual
-- Company B UUID in order to explicitly attempt a forged write.
select set_config(
  'phase4.company_b_id',
  (
    select company_id::text
    from public.company_users
    where user_id =
      '22222222-2222-4222-8222-222222222222'
  ),
  true
);


-- ============================================================
-- 5. AUTHENTICATE AS USER A
-- ============================================================

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","email":"phase4-a@example.test"}';


-- TEST 1
-- User A resolves to Company A.

select isnt(
  public.user_company_id(),
  null::uuid,
  'User A resolves to Company A'
);


-- TEST 2
-- User A sees Company A's project.

select results_eq(
  $$
    select count(*)
    from public.projects
    where id =
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  $$,
  array[1::bigint],
  'User A can read Company A project'
);


-- TEST 3
-- User A cannot see Company B's project.

select results_eq(
  $$
    select count(*)
    from public.projects
    where id =
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  $$,
  array[0::bigint],
  'User A cannot read Company B project'
);


-- ============================================================
-- 6. FORGED CROSS-TENANT INSERT
--
-- User A explicitly supplies Company B's real company_id.
-- projects_insert WITH CHECK must reject this.
-- ============================================================

select throws_ok(
  $$
    insert into public.projects (
      id,
      company_id,
      created_by,
      title,
      status
    )
    values (
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      current_setting('phase4.company_b_id')::uuid,
      '11111111-1111-4111-8111-111111111111',
      'Forged Company B Project',
      'Active'
    )
  $$,
  '42501',
  null,
  'User A cannot insert a project into Company B'
);


-- TEST 5
-- Verify the forged row does not exist.

set local role postgres;

select results_eq(
  $$
    select count(*)
    from public.projects
    where id =
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  $$,
  array[0::bigint],
  'Cross-tenant project insert created no row'
);


-- ============================================================
-- 7. CROSS-TENANT UPDATE
--
-- User A attempts to update Company B's project.
-- ============================================================

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","email":"phase4-a@example.test"}';

update public.projects
set title = 'HACKED BY COMPANY A'
where id =
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';


-- TEST 6
-- Company B's row must remain unchanged.

set local role postgres;

select results_eq(
  $$
    select title
    from public.projects
    where id =
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  $$,
  array['Company B Project'::text],
  'User A cannot update Company B project'
);


-- ============================================================
-- 8. CROSS-TENANT DELETE
--
-- User A attempts to delete Company B's project.
-- ============================================================

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","email":"phase4-a@example.test"}';

delete from public.projects
where id =
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';


-- TEST 7
-- Company B's row must still exist.

set local role postgres;

select results_eq(
  $$
    select count(*)
    from public.projects
    where id =
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  $$,
  array[1::bigint],
  'User A cannot delete Company B project'
);


-- ============================================================
-- 9. LEGITIMATE OWN-COMPANY INSERT
--
-- User A is an owner, so the projects_insert policy permits
-- creation inside Company A.
-- ============================================================

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","email":"phase4-a@example.test"}';

insert into public.projects (
  id,
  company_id,
  created_by,
  title,
  status
)
values (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  public.user_company_id(),
  auth.uid(),
  'Allowed Company A Project',
  'Active'
);


-- TEST 8
-- Confirm legitimate own-company write succeeded.

select results_eq(
  $$
    select count(*)
    from public.projects
    where id =
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  $$,
  array[1::bigint],
  'User A can insert into Company A'
);


-- ============================================================
-- 10. ANONYMOUS TABLE BOUNDARY
-- ============================================================

set local role postgres;


-- TEST 9
-- Phase 4 should have removed anon SELECT on projects.

select isnt(
  has_table_privilege(
    'anon',
    'public.projects',
    'SELECT'
  ),
  true,
  'Anon does not have SELECT privilege on projects'
);


-- ============================================================
-- 11. REVERSE TENANT VISIBILITY
--
-- Authenticate as User B and verify Company A remains invisible.
-- ============================================================

set local role authenticated;

set local "request.jwt.claims" =
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","email":"phase4-b@example.test"}';


-- TEST 10

select results_eq(
  $$
    select count(*)
    from public.projects
    where id =
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  $$,
  array[0::bigint],
  'User B cannot read Company A project'
);


select * from finish();

rollback;
