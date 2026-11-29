begin;

-- Phase 1: additive production-schema reconciliation.
-- No DROP operations.
-- No renames.
-- No primary-key conversions.
-- IMPORTANT: estimates.id remains bigint in Production.

-- ============================================================
-- CRM
-- ============================================================

alter table public.crm
  add column if not exists created_by uuid;

alter table public.crm
  add column if not exists project_site text;


-- ============================================================
-- TIMECARDS
-- ============================================================

alter table public.timecards
  add column if not exists created_by uuid;

alter table public.timecards
  add column if not exists reject_reason text;

alter table public.timecards
  add column if not exists labour_cost numeric(14,2);

alter table public.timecards
  add column if not exists approved_by_name text;

alter table public.timecards
  add column if not exists exported_at timestamptz;

alter table public.timecards
  add column if not exists updated_at timestamptz default now();


-- ============================================================
-- ESTIMATES
-- ============================================================
-- DO NOT alter estimates.id.
-- Production uses bigint while the canonical schema expects uuid.
-- That conflict requires a separate, explicitly planned migration.

alter table public.estimates
  add column if not exists created_by uuid;

alter table public.estimates
  add column if not exists notes text;

alter table public.estimates
  add column if not exists client_address text;

alter table public.estimates
  add column if not exists labour_rate numeric(14,2);

alter table public.estimates
  add column if not exists markup_percentage numeric;

alter table public.estimates
  add column if not exists tax_percentage numeric;

alter table public.estimates
  add column if not exists total_amount numeric(14,2);

alter table public.estimates
  add column if not exists project_id uuid;

alter table public.estimates
  add column if not exists updated_at timestamptz default now();


-- ============================================================
-- PROPOSALS
-- ============================================================

alter table public.proposals
  add column if not exists created_by uuid;

alter table public.proposals
  add column if not exists notes text;

alter table public.proposals
  add column if not exists total_amount numeric(14,2);

alter table public.proposals
  add column if not exists scope_of_work text;

alter table public.proposals
  add column if not exists estimate_id uuid;

alter table public.proposals
  add column if not exists updated_at timestamptz default now();


-- ============================================================
-- PROJECTS
-- ============================================================

alter table public.projects
  add column if not exists created_by uuid;

alter table public.projects
  add column if not exists client_id uuid;

alter table public.projects
  add column if not exists site text;

alter table public.projects
  add column if not exists approved_changes numeric(14,2);

alter table public.projects
  add column if not exists revised_contract numeric(14,2);

alter table public.projects
  add column if not exists approved_days numeric;

alter table public.projects
  add column if not exists revised_end_date date;

alter table public.projects
  add column if not exists estimate_id uuid;

alter table public.projects
  add column if not exists updated_at timestamptz default now();


-- ============================================================
-- TASKS
-- ============================================================

alter table public.tasks
  add column if not exists created_by uuid;

alter table public.tasks
  add column if not exists project_id uuid;

alter table public.tasks
  add column if not exists assigned_to text;

alter table public.tasks
  add column if not exists updated_at timestamptz default now();


-- Refresh the PostgREST schema cache after this transaction commits.
notify pgrst, 'reload schema';

commit;
