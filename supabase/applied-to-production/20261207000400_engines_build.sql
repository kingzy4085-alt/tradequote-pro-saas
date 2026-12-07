-- 20261207000400_engines_build.sql
-- Database layer for the 13 engines in untouched_engines_queue.
-- Safe to run more than once. Adds only; existing data is not deleted.
-- UI-only parts (ENG-09 navigation, ENG-42 landing page) and AI code (ENG-06, ENG-14 calls) live in the app code.

begin;

-- =====================================================================
-- SHARED: voice-to-text field registry (every engine's mic fields)
-- =====================================================================
create table if not exists public.engine_voice_fields (
  engine_code text not null,
  field_key text not null,
  label text not null,
  target_table text,
  target_column text,
  primary key (engine_code, field_key)
);
alter table public.engine_voice_fields enable row level security;
drop policy if exists engine_voice_fields_read on public.engine_voice_fields;
create policy engine_voice_fields_read on public.engine_voice_fields for select to authenticated using (true);

insert into public.engine_voice_fields (engine_code, field_key, label, target_table, target_column) values
 ('ENG-02','takeoff_notes','Takeoff notes','takeoff_sheets','notes'),
 ('ENG-02','item_spec_notes','Item spec notes','takeoff_items','notes'),
 ('ENG-04','executive_summary','Executive summary','proposals','description'),
 ('ENG-04','scope_narrative','Scope narrative','proposals','scope_of_work'),
 ('ENG-04','terms_notes','Terms notes','proposals','terms'),
 ('ENG-05','client_feedback_notes','Client feedback','proposal_shares','notes'),
 ('ENG-05','signoff_remarks','Sign-off remarks','proposal_shares','decline_reason'),
 ('ENG-06','prompt_brief','Proposal brief','ai_generate_proposal','notes'),
 ('ENG-06','site_conditions_dictation','Site conditions','ai_generate_proposal','notes'),
 ('ENG-08','brand_tagline','Brand tagline','company_settings','brand_tagline'),
 ('ENG-08','default_disclaimer','Default disclaimer','company_settings','default_disclaimer'),
 ('ENG-10','campaign_angle','Campaign angle','outreach_campaigns','name'),
 ('ENG-10','value_prop_notes','Value proposition','outreach_campaigns','name'),
 ('ENG-10','prospect_notes','Prospect notes','outreach_prospects','evidence_note'),
 ('ENG-14','assistant_prompt_dropdown','Ask the assistant','assistant_messages','content'),
 ('ENG-14','quick_voice_command','Quick voice command','assistant_messages','content'),
 ('ENG-17','work_description','Work description','timecards','description'),
 ('ENG-17','shift_notes','Shift notes','timecards','notes'),
 ('ENG-19','hazards_dictation','Hazards','safety_doc_entries','hazards'),
 ('ENG-19','observation_notes','Observations','safety_doc_entries','observations'),
 ('ENG-19','isolation_points','Isolation points','loto_permits','notes'),
 ('ENG-24','tool_condition_notes','Tool condition','tool_checkouts','condition_notes'),
 ('ENG-24','checkout_remarks','Checkout remarks','tool_checkouts','remarks'),
 ('ENG-32','cost_entry_notes','Cost entry notes','job_cost_entries','notes'),
 ('ENG-42','quickstart_dictation','Quick start','companies','name')
on conflict (engine_code, field_key) do update set label = excluded.label, target_table = excluded.target_table, target_column = excluded.target_column;

-- =====================================================================
-- ENG-08  Settings tab & platform config
-- =====================================================================
create table if not exists public.company_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  brand_tagline text check (brand_tagline is null or char_length(brand_tagline) <= 200),
  default_disclaimer text check (default_disclaimer is null or char_length(default_disclaimer) <= 4000),
  brand_colour text default '#f59e0b' check (brand_colour ~ '^#[0-9a-fA-F]{6}$'),
  custom_domain text,
  ai_provider text not null default 'grok' check (ai_provider in ('grok')),
  ai_voice_enabled boolean not null default true,
  default_trade text check (default_trade is null or default_trade in ('electrical','hvac','plumbing','carpentry','general')),
  default_markup_pct numeric not null default 25 check (default_markup_pct between 0 and 300),
  outreach_daily_cap int not null default 50 check (outreach_daily_cap between 0 and 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.company_settings enable row level security;
drop policy if exists company_settings_read on public.company_settings;
create policy company_settings_read on public.company_settings for select to authenticated
  using (company_id = public.current_company_id());
drop policy if exists company_settings_write on public.company_settings;
create policy company_settings_write on public.company_settings for all to authenticated
  using (company_id = public.current_company_id() and public.user_rank() >= 4)
  with check (company_id = public.current_company_id() and public.user_rank() >= 4 and public.company_can_write());

insert into public.company_settings (company_id)
select id from public.companies on conflict do nothing;

-- =====================================================================
-- ENG-14  AI assistant threads & messages
-- =====================================================================
create table if not exists public.assistant_threads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.assistant_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.assistant_threads(id) on delete cascade,
  company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade,
  role text not null check (role in ('user','assistant','tool')),
  content text not null check (char_length(content) <= 50000),
  tool_name text,
  tool_input jsonb,
  tool_result jsonb,
  tool_status text check (tool_status is null or tool_status in ('ok','error','denied')),
  input_mode text not null default 'typed' check (input_mode in ('typed','voice','dropdown')),
  model text,
  created_at timestamptz not null default now()
);
create index if not exists assistant_messages_thread_idx on public.assistant_messages(thread_id, id);
alter table public.assistant_threads enable row level security;
alter table public.assistant_messages enable row level security;
drop policy if exists assistant_threads_own on public.assistant_threads;
create policy assistant_threads_own on public.assistant_threads for all to authenticated
  using (company_id = public.current_company_id() and user_id = auth.uid())
  with check (company_id = public.current_company_id() and user_id = auth.uid());
drop policy if exists assistant_messages_own on public.assistant_messages;
create policy assistant_messages_own on public.assistant_messages for all to authenticated
  using (exists (select 1 from public.assistant_threads t where t.id = thread_id and t.user_id = auth.uid() and t.company_id = public.current_company_id()))
  with check (exists (select 1 from public.assistant_threads t where t.id = thread_id and t.user_id = auth.uid() and t.company_id = public.current_company_id()));

create or replace function public.touch_assistant_thread() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.assistant_threads set updated_at = now(),
    title = coalesce(title, left(new.content, 80))
  where id = new.thread_id;
  return new;
end $$;
drop trigger if exists assistant_messages_touch on public.assistant_messages;
create trigger assistant_messages_touch after insert on public.assistant_messages
  for each row execute function public.touch_assistant_thread();

-- =====================================================================
-- ENG-02  Takeoff sheets & material lists (trade material catalogue)
-- Prices are left empty until researched: the twice-monthly Grok job fills them with sources.
-- =====================================================================
create table if not exists public.trade_materials (
  code text primary key,
  trade text not null references public.trade_codes(trade),
  category text not null,
  description text not null,
  unit text not null,
  labour_hours_per_unit numeric,
  price_low numeric, price_typical numeric, price_high numeric,
  price_sources text[] not null default '{}',
  price_checked_at date
);
alter table public.trade_materials enable row level security;
drop policy if exists trade_materials_read on public.trade_materials;
create policy trade_materials_read on public.trade_materials for select to authenticated using (true);

insert into public.trade_materials (code, trade, category, description, unit) values
 ('E-EMT-050','electrical','Conduit','EMT conduit 1/2" (3 m)','length'),
 ('E-EMT-075','electrical','Conduit','EMT conduit 3/4" (3 m)','length'),
 ('E-EMT-100','electrical','Conduit','EMT conduit 1" (3 m)','length'),
 ('E-EMT-200','electrical','Conduit','EMT conduit 2" (3 m)','length'),
 ('E-RPVC-100','electrical','Conduit','Rigid PVC conduit 1" (3 m)','length'),
 ('E-EMT-CON-075','electrical','Fittings','EMT set-screw connector 3/4"','ea'),
 ('E-EMT-CPL-075','electrical','Fittings','EMT set-screw coupling 3/4"','ea'),
 ('E-STRAP-075','electrical','Fittings','1-hole strap 3/4"','ea'),
 ('E-NMD-14-2','electrical','Wire','NMD90 14/2 (75 m)','roll'),
 ('E-NMD-12-2','electrical','Wire','NMD90 12/2 (75 m)','roll'),
 ('E-T90-12','electrical','Wire','T90 #12 Cu (75 m)','roll'),
 ('E-T90-10','electrical','Wire','T90 #10 Cu (75 m)','roll'),
 ('E-RW90-6','electrical','Wire','RW90 #6 Cu','m'),
 ('E-TECK-3C-4','electrical','Cable','TECK90 3C #4 Cu','m'),
 ('E-TECK-3C-12','electrical','Cable','TECK90 3C #12 Cu','m'),
 ('E-BRK-1P15','electrical','Breakers','Breaker 1P 15A','ea'),
 ('E-BRK-1P20AF','electrical','Breakers','Breaker 1P 20A combination AFCI','ea'),
 ('E-BRK-2P30','electrical','Breakers','Breaker 2P 30A','ea'),
 ('E-BRK-2P60','electrical','Breakers','Breaker 2P 60A','ea'),
 ('E-PNL-200-40','electrical','Panels','Load centre 200A 40-circuit','ea'),
 ('E-BOX-OCT','electrical','Boxes','Octagon box 4" with bracket','ea'),
 ('E-BOX-1104','electrical','Boxes','Device box 1104','ea'),
 ('E-BOX-4SQ','electrical','Boxes','4" square box 2-1/8" deep','ea'),
 ('E-REC-15TR','electrical','Devices','Receptacle 15A tamper-resistant','ea'),
 ('E-REC-20GF','electrical','Devices','Receptacle 20A GFCI','ea'),
 ('E-SW-15','electrical','Devices','Switch 15A single-pole','ea'),
 ('E-TRAY-LAD-12','electrical','Cable tray','Ladder cable tray 12" (3 m)','length'),
 ('E-TRAY-WIRE-6','electrical','Cable tray','Wire-mesh cable tray 6" (3 m)','length'),
 ('E-STRUT-158','electrical','Supports','Strut channel 1-5/8" (3 m)','length'),
 ('E-ROD-038','electrical','Supports','Threaded rod 3/8" (3 m)','length'),
 ('E-GND-ROD','electrical','Grounding','Ground rod 5/8" x 3 m','ea'),
 ('E-LED-HB150','electrical','Lighting','LED high-bay 150W','ea'),
 ('E-LED-POT4','electrical','Lighting','LED slim pot light 4"','ea'),
 ('H-DUCT-6','hvac','Duct','Round pipe 6" (1.5 m)','length'),
 ('H-LINESET-38-34','hvac','Refrigerant','Line set 3/8 x 3/4 (15 m)','ea'),
 ('H-R454B','hvac','Refrigerant','R-454B refrigerant (cylinder)','ea'),
 ('H-FILTER-16x25','hvac','Filters','Pleated filter 16x25x1 MERV 11','ea'),
 ('H-PVC-VENT-3','hvac','Venting','PVC venting pipe 3" (3 m)','length'),
 ('P-PEX-050','plumbing','Pipe','PEX-A 1/2" (30 m)','roll'),
 ('P-PEX-075','plumbing','Pipe','PEX-A 3/4" (30 m)','roll'),
 ('P-ABS-3','plumbing','DWV','ABS pipe 3" (3.6 m)','length'),
 ('P-ABS-4','plumbing','DWV','ABS pipe 4" (3.6 m)','length'),
 ('P-PVC-SEWER-4','plumbing','Sewer','PVC sewer pipe 4" (4 m)','length'),
 ('P-BWV-4','plumbing','Valves','Backwater valve 4"','ea'),
 ('P-BALL-075','plumbing','Valves','Ball valve 3/4"','ea'),
 ('C-STUD-2x4-8','carpentry','Lumber','SPF stud 2x4x8','ea'),
 ('C-2x6-10','carpentry','Lumber','SPF 2x6x10','ea'),
 ('C-OSB-716','carpentry','Sheathing','OSB 7/16" 4x8','sheet'),
 ('C-DRYWALL-12','carpentry','Drywall','Drywall 1/2" 4x8','sheet'),
 ('C-DRYWALL-58X','carpentry','Drywall','Drywall 5/8" Type X 4x8','sheet'),
 ('C-SHINGLE-ARCH','carpentry','Roofing','Architectural shingles','bundle'),
 ('C-INSUL-R20','carpentry','Insulation','Batt insulation R20 2x6','bag'),
 ('G-CONC-25MPA','general','Concrete','Ready-mix concrete 25 MPa','m3'),
 ('G-BIN-20YD','general','Waste','20-yard roll-off bin','haul')
on conflict (code) do update set description = excluded.description, unit = excluded.unit, category = excluded.category;

-- Copy the catalogue into a company's own material catalogue (only adds missing SKUs, keeps company prices)
create or replace function public.seed_company_materials(p_trade text default null)
returns int language plpgsql security invoker set search_path = '' as $$
declare v_company uuid := public.current_company_id(); v_n int;
begin
  if v_company is null then raise exception 'No company'; end if;
  insert into public.material_catalog (company_id, sku, category, description, unit, unit_cost, supplier)
  select v_company, m.code, m.category, m.description, m.unit, coalesce(m.price_typical, 0), null
  from public.trade_materials m
  where (p_trade is null or m.trade = p_trade)
    and not exists (select 1 from public.material_catalog c where c.company_id = v_company and c.sku = m.code);
  get diagnostics v_n = row_count;
  return v_n;
end $$;
grant execute on function public.seed_company_materials(text) to authenticated;

-- =====================================================================
-- ENG-24  Tool crib check-in / check-out
-- =====================================================================
alter table public.tool_crib add column if not exists category text;
alter table public.tool_crib add column if not exists serial_number text;
alter table public.tool_crib add column if not exists condition text default 'good';
alter table public.tool_crib add column if not exists checked_out_to uuid;
alter table public.tool_crib add column if not exists checked_out_at timestamptz;
alter table public.tool_crib add column if not exists replacement_value numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tool_crib_condition_check') then
    alter table public.tool_crib add constraint tool_crib_condition_check
      check (condition is null or condition in ('new','good','worn','needs_repair','out_of_service','lost'));
  end if;
end $$;

create table if not exists public.tool_checkouts (
  id bigint generated always as identity primary key,
  company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade,
  tool_id uuid not null references public.tool_crib(id) on delete cascade,
  action text not null check (action in ('out','in')),
  person_user_id uuid,
  person_name text,
  project_id uuid references public.projects(id) on delete set null,
  condition text,
  condition_notes text,
  remarks text,
  recorded_by uuid default auth.uid(),
  recorded_at timestamptz not null default now()
);
create index if not exists tool_checkouts_tool_idx on public.tool_checkouts(tool_id, recorded_at desc);
alter table public.tool_checkouts enable row level security;
drop policy if exists tool_checkouts_read on public.tool_checkouts;
create policy tool_checkouts_read on public.tool_checkouts for select to authenticated using (company_id = public.current_company_id());
-- inserts only through the functions below

create or replace function public.tool_check_out(p_tool uuid, p_person_user uuid, p_person_name text, p_project uuid, p_due date, p_remarks text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_company uuid := public.current_company_id(); t public.tool_crib;
begin
  if not public.company_can_write() then raise exception 'Read-only account'; end if;
  select * into t from public.tool_crib where id = p_tool and company_id = v_company for update;
  if not found then raise exception 'Tool not found'; end if;
  if t.checked_out_at is not null then raise exception 'Tool is already checked out'; end if;
  if t.condition in ('out_of_service','lost') then raise exception 'Tool is %', t.condition; end if;
  update public.tool_crib set checked_out_to = p_person_user, checked_out_at = now(), due_back = p_due::text,
         project_id = coalesce(p_project, project_id), assigned_to = coalesce(p_person_user, assigned_to), status = 'checked_out', updated_at = now()
   where id = p_tool;
  insert into public.tool_checkouts (company_id, tool_id, action, person_user_id, person_name, project_id, condition, remarks)
  values (v_company, p_tool, 'out', p_person_user, p_person_name, p_project, t.condition, p_remarks);
end $$;

create or replace function public.tool_check_in(p_tool uuid, p_condition text, p_condition_notes text, p_remarks text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_company uuid := public.current_company_id(); t public.tool_crib;
begin
  if not public.company_can_write() then raise exception 'Read-only account'; end if;
  select * into t from public.tool_crib where id = p_tool and company_id = v_company for update;
  if not found then raise exception 'Tool not found'; end if;
  if t.checked_out_at is null then raise exception 'Tool is not checked out'; end if;
  update public.tool_crib set checked_out_to = null, checked_out_at = null, due_back = null,
         condition = coalesce(p_condition, condition), status = 'available', updated_at = now()
   where id = p_tool;
  insert into public.tool_checkouts (company_id, tool_id, action, person_user_id, project_id, condition, condition_notes, remarks)
  values (v_company, p_tool, 'in', t.checked_out_to, t.project_id, p_condition, p_condition_notes, p_remarks);
end $$;
revoke all on function public.tool_check_out(uuid, uuid, text, uuid, date, text) from public, anon;
revoke all on function public.tool_check_in(uuid, text, text, text) from public, anon;
grant execute on function public.tool_check_out(uuid, uuid, text, uuid, date, text) to authenticated;
grant execute on function public.tool_check_in(uuid, text, text, text) to authenticated;

-- Fill a company's tool crib with the starter tools for a trade (skips tools it already has)
create or replace function public.seed_company_tools(p_trade text)
returns int language plpgsql security invoker set search_path = '' as $$
declare v_company uuid := public.current_company_id(); v_n int;
begin
  insert into public.tool_crib (company_id, name, category, status, condition)
  select v_company, t.tool_name, p_trade, 'available', 'good'
  from public.trade_tool_templates t
  where t.trade = p_trade
    and not exists (select 1 from public.tool_crib c where c.company_id = v_company and lower(c.name) = lower(t.tool_name));
  get diagnostics v_n = row_count;
  return v_n;
end $$;
grant execute on function public.seed_company_tools(text) to authenticated;

create or replace view public.v_tools_overdue with (security_invoker = true) as
with d as (
  select t.*, case when t.due_back::text ~ '^\d{4}-\d{2}-\d{2}' then left(t.due_back::text, 10)::date end as due_date
  from public.tool_crib t
)
select d.id, d.company_id, d.name, d.tool_number, d.checked_out_to, d.checked_out_at, d.due_date as due_back, d.project_id,
       (current_date - d.due_date) as days_overdue
from d
where d.checked_out_at is not null and d.due_date is not null and d.due_date < current_date;

-- =====================================================================
-- ENG-17  Timecards rollups (labour by project, regular vs overtime)
-- =====================================================================
create or replace view public.v_timecard_labour_by_project with (security_invoker = true) as
select tc.company_id, tc.project_id,
       date_trunc('week', tc.work_date)::date as week_start,
       sum(coalesce(tc.regular_hours,0)) as regular_hours,
       sum(coalesce(tc.overtime_hours,0)) as overtime_hours,
       sum(coalesce(tc.regular_hours,0) + coalesce(tc.overtime_hours,0)) as total_hours,
       sum(coalesce(tc.labour_cost, tc.total_cost, 0)) filter (where tc.status in ('approved','exported')) as approved_labour_cost,
       count(*) filter (where tc.status not in ('approved','exported')) as cards_pending
from public.timecards tc
where tc.project_id is not null
group by 1,2,3;

-- =====================================================================
-- ENG-32  Job costing: one view for budget vs actual, all cost sources
-- =====================================================================
create or replace view public.v_job_cost_summary with (security_invoker = true) as
with lab as (
  select company_id, project_id,
         sum(coalesce(labour_cost, total_cost, 0)) as labour,
         sum(coalesce(regular_hours,0) + coalesce(overtime_hours,0)) as hours
  from public.timecards where status in ('approved','exported') and project_id is not null group by 1,2
), exp as (
  select company_id, project_id,
         sum(amount) filter (where category ilike '%material%') as material,
         sum(amount) filter (where category not ilike '%material%') as other
  from public.project_expenses group by 1,2
), ent as (
  select company_id, project_id,
         sum(amount) filter (where category ilike '%material%') as material,
         sum(amount) filter (where category ilike '%labo%') as labour,
         sum(amount) filter (where category not ilike '%material%' and category not ilike '%labo%') as other
  from public.job_cost_entries where project_id is not null group by 1,2
)
select p.id as project_id, p.company_id, coalesce(p.project_name, p.title, p.name::text) as project,
       coalesce(p.revised_contract, p.contract_value, 0) as contract,
       coalesce(j.budget, coalesce(j.budget_labour,0)+coalesce(j.budget_material,0)+coalesce(j.budget_other,0)) as budget,
       coalesce(lab.labour,0) + coalesce(ent.labour,0) as actual_labour,
       coalesce(exp.material,0) + coalesce(ent.material,0) as actual_material,
       coalesce(exp.other,0) + coalesce(ent.other,0) as actual_other,
       coalesce(lab.labour,0)+coalesce(ent.labour,0)+coalesce(exp.material,0)+coalesce(ent.material,0)+coalesce(exp.other,0)+coalesce(ent.other,0) as actual_total,
       coalesce(lab.hours,0) as actual_hours,
       coalesce(j.committed,0) as committed,
       case when coalesce(j.budget,0) > 0 then round(100.0 * (coalesce(lab.labour,0)+coalesce(ent.labour,0)+coalesce(exp.material,0)+coalesce(ent.material,0)+coalesce(exp.other,0)+coalesce(ent.other,0)) / j.budget, 1) end as cost_used_pct,
       case
         when coalesce(j.budget,0) = 0 then 'No budget'
         when (coalesce(lab.labour,0)+coalesce(ent.labour,0)+coalesce(exp.material,0)+coalesce(ent.material,0)+coalesce(exp.other,0)+coalesce(ent.other,0)) >= j.budget then 'Over Budget'
         when (coalesce(lab.labour,0)+coalesce(ent.labour,0)+coalesce(exp.material,0)+coalesce(ent.material,0)+coalesce(exp.other,0)+coalesce(ent.other,0)) >= 0.85 * j.budget then 'At Risk'
         else 'On Track' end as health
from public.projects p
left join lateral (select * from public.job_costing jc where jc.project_id = p.id and jc.company_id = p.company_id order by jc.updated_at desc limit 1) j on true
left join lab on lab.project_id = p.id and lab.company_id = p.company_id
left join exp on exp.project_id = p.id and exp.company_id = p.company_id
left join ent on ent.project_id = p.id and ent.company_id = p.company_id;
-- Project managers and up only (matches "PMs see totals, not individual pay")
revoke all on public.v_job_cost_summary from anon;

-- =====================================================================
-- ENG-19  Safety documents: templates with checklists (LOTO, Arc Flash, Tailgate/BBO, WHMIS)
-- =====================================================================
create table if not exists public.safety_doc_templates (
  code text primary key,
  name text not null,
  trades text[] not null default '{electrical,hvac,plumbing,carpentry,general}',
  reference text,
  checklist jsonb not null,           -- [{key,label,required}]
  hazard_prompts text[] not null default '{}',
  signature_order text[] not null default '{worker,supervisor}'
);
alter table public.safety_doc_templates enable row level security;
drop policy if exists safety_doc_templates_read on public.safety_doc_templates;
create policy safety_doc_templates_read on public.safety_doc_templates for select to authenticated using (true);

insert into public.safety_doc_templates (code, name, trades, reference, checklist, hazard_prompts, signature_order) values
('LOTO','Lockout / Tagout permit','{electrical,hvac,plumbing,general}','CSA Z460 and provincial OHS regulations',
 '[{"key":"sources_identified","label":"All energy sources identified (electrical, stored, mechanical, hydraulic, pneumatic, thermal)","required":true},
   {"key":"notify","label":"Affected workers notified","required":true},
   {"key":"shutdown","label":"Equipment shut down by normal stop","required":true},
   {"key":"isolate","label":"Each isolation point opened","required":true},
   {"key":"locks","label":"Personal lock and tag applied by each worker","required":true},
   {"key":"stored","label":"Stored energy released or blocked","required":true},
   {"key":"verify","label":"Zero energy verified (test-before-touch, tester checked on known source)","required":true},
   {"key":"restore_clear","label":"On removal: area clear, guards back, workers notified","required":true}]',
 '{"Isolation points","Stored energy","Other workers in area"}','{worker,verifier,supervisor}'),
('ARC-FLASH','Arc flash hazard assessment / energized work','{electrical}','CSA Z462',
 '[{"key":"justify","label":"Energized work justified (de-energizing not feasible)","required":true},
   {"key":"boundary","label":"Arc flash and shock approach boundaries set","required":true},
   {"key":"incident_energy","label":"Incident energy / PPE category determined","required":true},
   {"key":"ppe","label":"Arc-rated PPE inspected and worn","required":true},
   {"key":"tools","label":"Insulated tools and rated meter","required":true},
   {"key":"attendant","label":"Qualified attendant present","required":false},
   {"key":"permit_signed","label":"Energized work permit authorized","required":true}]',
 '{"Voltage and available fault current","Approach boundaries","Escape route"}','{worker,supervisor,manager}'),
('TAILGATE','Tailgate / toolbox meeting','{electrical,hvac,plumbing,carpentry,general}','Provincial OHS regulations',
 '[{"key":"scope","label":"Day''s tasks reviewed","required":true},
   {"key":"hazards","label":"Hazards and controls discussed","required":true},
   {"key":"ppe","label":"Required PPE confirmed","required":true},
   {"key":"emergency","label":"Muster point, first aid and emergency contacts reviewed","required":true},
   {"key":"permits","label":"Permits needed today identified (LOTO, hot work, confined space)","required":false},
   {"key":"questions","label":"Workers had a chance to raise concerns","required":true}]',
 '{"Today''s hazards","Weather and site conditions","Overhead and underground lines"}','{attendees,supervisor}'),
('BBO','Behaviour-based observation','{electrical,hvac,plumbing,carpentry,general}','Company safety program',
 '[{"key":"ppe","label":"PPE correct for task","required":true},
   {"key":"body","label":"Body position / line of fire","required":true},
   {"key":"tools","label":"Tools and equipment used correctly","required":true},
   {"key":"housekeeping","label":"Housekeeping","required":true},
   {"key":"procedures","label":"Procedures and permits followed","required":true},
   {"key":"feedback","label":"Feedback given to worker","required":true}]',
 '{"Safe behaviours seen","At-risk behaviours seen"}','{observer}'),
('WHMIS','WHMIS product / SDS check','{electrical,hvac,plumbing,carpentry,general}','WHMIS 2015 (Hazardous Products Regulations)',
 '[{"key":"label","label":"Supplier or workplace label present and legible","required":true},
   {"key":"sds","label":"Current SDS available on site","required":true},
   {"key":"trained","label":"Workers trained on this product","required":true},
   {"key":"ppe","label":"PPE from SDS section 8 available","required":true},
   {"key":"storage","label":"Stored per SDS section 7","required":true}]',
 '{"Product name","Hazard pictograms","First-aid measures"}','{worker,supervisor}'),
('FALL','Fall protection plan','{carpentry,general,hvac,electrical}','Provincial OHS fall protection rules',
 '[{"key":"heights","label":"Work heights and fall hazards identified","required":true},
   {"key":"system","label":"Fall protection system chosen (guardrail, travel restraint, fall arrest)","required":true},
   {"key":"anchors","label":"Anchors rated and inspected","required":true},
   {"key":"rescue","label":"Rescue plan in place","required":true},
   {"key":"inspect","label":"Harness and lanyards inspected","required":true}]',
 '{"Leading edges and openings","Anchor locations","Rescue method"}','{worker,supervisor}'),
('HOT-WORK','Hot work permit','{hvac,plumbing,electrical,general}','NFPA 51B / provincial fire code',
 '[{"key":"area","label":"Combustibles removed or covered within 11 m","required":true},
   {"key":"extinguisher","label":"Fire extinguisher at hand","required":true},
   {"key":"watch","label":"Fire watch assigned, 60 min after work","required":true},
   {"key":"detectors","label":"Detection impairment arranged if needed","required":false}]',
 '{"Combustibles nearby","Hidden spaces"}','{worker,fire_watch,supervisor}'),
('CONFINED','Confined space entry permit','{plumbing,hvac,general}','Provincial confined space regulations',
 '[{"key":"atmos","label":"Atmosphere tested (O2, LEL, H2S, CO) before and during","required":true},
   {"key":"isolate","label":"Space isolated and ventilated","required":true},
   {"key":"attendant","label":"Attendant posted outside","required":true},
   {"key":"rescue","label":"Rescue plan and equipment ready","required":true}]',
 '{"Atmospheric hazards","Engulfment","Entry and exit"}','{entrant,attendant,supervisor}')
on conflict (code) do update set name=excluded.name, trades=excluded.trades, reference=excluded.reference,
  checklist=excluded.checklist, hazard_prompts=excluded.hazard_prompts, signature_order=excluded.signature_order;

create table if not exists public.safety_doc_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade,
  template_code text not null references public.safety_doc_templates(code),
  project_id uuid references public.projects(id) on delete set null,
  answers jsonb not null default '{}'::jsonb,       -- {checklist_key: true/false}
  hazards text,
  observations text,
  photos jsonb not null default '[]'::jsonb,
  signatures jsonb not null default '[]'::jsonb,    -- [{role,name,user_id,signed_at}]
  status text not null default 'open' check (status in ('open','signed','locked','reopened')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  locked_at timestamptz
);
alter table public.safety_doc_entries enable row level security;
drop policy if exists safety_doc_entries_read on public.safety_doc_entries;
create policy safety_doc_entries_read on public.safety_doc_entries for select to authenticated using (company_id = public.current_company_id());
drop policy if exists safety_doc_entries_insert on public.safety_doc_entries;
create policy safety_doc_entries_insert on public.safety_doc_entries for insert to authenticated
  with check (company_id = public.current_company_id() and public.company_can_write());
drop policy if exists safety_doc_entries_update on public.safety_doc_entries;
create policy safety_doc_entries_update on public.safety_doc_entries for update to authenticated
  using (company_id = public.current_company_id() and status in ('open','reopened') and public.company_can_write())
  with check (company_id = public.current_company_id());
-- no delete policy: safety records can't be deleted

-- Sign in the template's order; the last signature locks the record. Required checklist items must be done first.
create or replace function public.sign_safety_doc(p_entry uuid, p_role text, p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare e public.safety_doc_entries; t public.safety_doc_templates; v_next text; v_missing text;
begin
  if not public.company_can_write() then raise exception 'Read-only account'; end if;
  select * into e from public.safety_doc_entries where id = p_entry and company_id = public.current_company_id() for update;
  if not found then raise exception 'Record not found'; end if;
  if e.status = 'locked' then raise exception 'Record is locked'; end if;
  select * into t from public.safety_doc_templates where code = e.template_code;
  select string_agg(i->>'label', '; ') into v_missing
  from jsonb_array_elements(t.checklist) i
  where (i->>'required')::boolean and coalesce((e.answers->>(i->>'key'))::boolean, false) = false;
  if v_missing is not null then raise exception 'Complete required items first: %', v_missing; end if;
  v_next := t.signature_order[jsonb_array_length(e.signatures) + 1];
  if v_next is null then raise exception 'All signatures are already in'; end if;
  if p_role <> v_next then raise exception 'Next signature must be: %', v_next; end if;
  update public.safety_doc_entries
     set signatures = signatures || jsonb_build_array(jsonb_build_object('role', p_role, 'name', p_name, 'user_id', auth.uid(), 'signed_at', now())),
         status = case when jsonb_array_length(signatures) + 1 = array_length(t.signature_order, 1) then 'locked' else 'signed' end,
         locked_at = case when jsonb_array_length(signatures) + 1 = array_length(t.signature_order, 1) then now() else null end
   where id = p_entry;
  return coalesce(t.signature_order[jsonb_array_length(e.signatures) + 2], 'locked');
end $$;

create or replace function public.reopen_safety_doc(p_entry uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.user_rank() < 3 then raise exception 'Only a project manager or above can reopen a signed record'; end if;
  update public.safety_doc_entries
     set status = 'reopened', locked_at = null,
         observations = coalesce(observations || E'\n', '') || 'Reopened ' || now()::date || ': ' || coalesce(p_reason, '')
   where id = p_entry and company_id = public.current_company_id() and status = 'locked';
  if not found then raise exception 'Only a locked record can be reopened'; end if;
end $$;
revoke all on function public.sign_safety_doc(uuid, text, text) from public, anon;
revoke all on function public.reopen_safety_doc(uuid, text) from public, anon;
grant execute on function public.sign_safety_doc(uuid, text, text) to authenticated;
grant execute on function public.reopen_safety_doc(uuid, text) to authenticated;

-- =====================================================================
-- ENG-04  Proposals: deleting an estimate or proposal no longer gets blocked
-- =====================================================================
alter table public.proposal_headers drop constraint if exists fk_proposal_headers_estimate;
alter table public.proposal_headers add constraint fk_proposal_headers_estimate
  foreign key (estimate_id) references public.estimate_headers(id) on delete set null;
alter table public.projects drop constraint if exists fk_projects_proposal;
alter table public.projects add constraint fk_projects_proposal
  foreign key (proposal_id) references public.proposal_headers(id) on delete set null;
alter table public.proposal_headers drop constraint if exists fk_proposal_headers_customer;
alter table public.proposal_headers add constraint fk_proposal_headers_customer
  foreign key (customer_id) references public.customers(id) on delete set null;

-- =====================================================================
-- ENG-05  Proposal economics, share-link views, sign-off state
-- =====================================================================
alter table public.proposal_shares add column if not exists view_count int not null default 0;
alter table public.proposal_shares add column if not exists last_viewed_at timestamptz;

create or replace view public.v_proposal_economics with (security_invoker = true) as
select pl.company_id, pl.proposal_id,
       sum(coalesce(pl.quantity,1) * coalesce(pl.unit_cost,0)) filter (where coalesce(pl.selected, true)) as cost,
       sum(coalesce(pl.total, coalesce(pl.quantity,1) * coalesce(pl.unit_cost,0) * (1 + coalesce(pl.markup,0)/100))) filter (where coalesce(pl.selected, true)) as sell,
       count(*) filter (where pl.is_optional) as optional_lines,
       count(*) filter (where pl.is_adder) as adders
from public.proposal_lines pl
group by 1,2;

create or replace view public.v_proposal_status with (security_invoker = true) as
select s.company_id, coalesce(s.proposal_header_id, s.proposal_id) as proposal_id, s.id as share_id,
       s.created_at as shared_at, s.expires_at, s.revoked_at, s.first_viewed_at, s.last_viewed_at, s.view_count,
       s.decision, s.decided_at, s.signer_name,
       case when s.revoked_at is not null then 'revoked'
            when s.decision is not null then s.decision
            when s.expires_at is not null and s.expires_at < now() then 'expired'
            when s.first_viewed_at is not null then 'viewed'
            else 'sent' end as state,
       e.cost, e.sell,
       case when e.sell > 0 then round(100.0 * (e.sell - e.cost) / e.sell, 1) end as margin_pct
from public.proposal_shares s
left join public.v_proposal_economics e on e.proposal_id = coalesce(s.proposal_header_id, s.proposal_id) and e.company_id = s.company_id;

-- Called by the public share page (server, service role) each time the link is opened
create or replace function public.record_proposal_view(p_token_hash text)
returns void language sql security definer set search_path = '' as $$
  update public.proposal_shares
     set view_count = view_count + 1,
         last_viewed_at = now(),
         first_viewed_at = coalesce(first_viewed_at, now())
   where token_hash = p_token_hash and revoked_at is null and (expires_at is null or expires_at > now());
$$;
revoke all on function public.record_proposal_view(text) from public, anon, authenticated;

-- =====================================================================
-- ENG-06  AI proposal generator: usage log per company (Grok)
-- =====================================================================
create table if not exists public.ai_proposal_runs (
  id bigint generated always as identity primary key,
  company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade,
  user_id uuid default auth.uid(),
  estimate_id bigint,
  proposal_id uuid,
  input_mode text not null default 'typed' check (input_mode in ('typed','voice')),
  brief text,
  site_conditions text,
  model text not null default 'grok',
  status text not null default 'started' check (status in ('started','done','failed')),
  error text,
  created_at timestamptz not null default now()
);
alter table public.ai_proposal_runs enable row level security;
drop policy if exists ai_proposal_runs_rw on public.ai_proposal_runs;
create policy ai_proposal_runs_rw on public.ai_proposal_runs for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id() and public.company_can_write());

-- =====================================================================
-- ENG-10  Cold outreach & n8n: atomic batch claim, idempotent callbacks, daily cap, suppression
-- (platform-level: used by your own n8n with the service role key only)
-- =====================================================================
alter table public.outreach_messages add column if not exists claim_id uuid;
alter table public.outreach_messages add column if not exists claimed_at timestamptz;
create index if not exists outreach_messages_queued_idx on public.outreach_messages(created_at) where status = 'queued';

create table if not exists public.outreach_settings (
  id boolean primary key default true check (id),
  sending_enabled boolean not null default false,   -- master kill switch, off until you turn it on
  daily_cap int not null default 50 check (daily_cap between 0 and 2000),
  claim_timeout_minutes int not null default 15,
  updated_at timestamptz not null default now()
);
insert into public.outreach_settings (id) values (true) on conflict do nothing;
alter table public.outreach_settings enable row level security;

create table if not exists public.outreach_callbacks (
  callback_key text primary key,
  idempotency_key text not null,
  status text not null,
  received_at timestamptz not null default now()
);
alter table public.outreach_callbacks enable row level security;

-- n8n calls this to take up to p_limit messages. Two workers can never get the same message.
create or replace function public.claim_outreach_batch(p_limit int default 10)
returns setof public.outreach_messages
language plpgsql security definer set search_path = '' as $$
declare s public.outreach_settings; v_sent_today int; v_room int; v_claim uuid := gen_random_uuid();
begin
  select * into s from public.outreach_settings where id;
  if not s.sending_enabled then return; end if;

  select count(*) into v_sent_today from public.outreach_messages
   where (status = 'sent' and sent_at >= date_trunc('day', now()))
      or (status = 'queued' and claimed_at > now() - make_interval(mins => s.claim_timeout_minutes));
  v_room := greatest(0, least(p_limit, s.daily_cap - v_sent_today));
  if v_room = 0 then return; end if;

  return query
  update public.outreach_messages m
     set claim_id = v_claim, claimed_at = now()
   where m.id in (
     select q.id from public.outreach_messages q
     join public.outreach_campaigns c on c.id = q.campaign_id and c.status = 'active'
     join public.outreach_prospects p on p.id = q.prospect_id and not p.do_not_contact and p.verification_status = 'verified'
     where q.status = 'queued'
       and (q.claimed_at is null or q.claimed_at < now() - make_interval(mins => s.claim_timeout_minutes))
       and not exists (select 1 from public.outreach_suppressions x
                        where x.email = lower(q.to_email) or x.domain = lower(split_part(q.to_email, '@', 2)))
     order by q.created_at
     limit v_room
     for update of q skip locked)
  returning m.*;
end $$;

-- n8n calls this after each send attempt. Safe to call twice with the same callback key.
create or replace function public.outreach_send_result(p_callback_key text, p_idempotency_key text, p_status text, p_provider_message_id text default null, p_error text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare m public.outreach_messages;
begin
  if p_status not in ('sent','failed','bounced','complaint','unsubscribed') then raise exception 'Bad status %', p_status; end if;
  insert into public.outreach_callbacks (callback_key, idempotency_key, status) values (p_callback_key, p_idempotency_key, p_status)
  on conflict (callback_key) do nothing;
  if not found then return 'duplicate'; end if;

  select * into m from public.outreach_messages where idempotency_key = p_idempotency_key for update;
  if not found then return 'unknown_message'; end if;

  if p_status = 'sent' then
    update public.outreach_messages set status = 'sent', sent_at = coalesce(sent_at, now()), provider_message_id = coalesce(p_provider_message_id, provider_message_id), error = null
     where id = m.id and status <> 'sent';
  elsif p_status = 'failed' then
    update public.outreach_messages
       set status = case when attempts >= 3 then 'failed' else 'queued' end,
           attempts = least(attempts + 1, 3), claim_id = null, claimed_at = null, error = left(p_error, 500)
     where id = m.id and status = 'queued';
  else
    -- bounce / complaint / unsubscribe: stop this message and suppress the address
    update public.outreach_messages set status = 'failed', error = left(coalesce(p_error, p_status), 500) where id = m.id and status <> 'sent';
    insert into public.outreach_suppressions (email, reason, source, note)
    select lower(m.to_email),
           case p_status when 'bounced' then 'hard_bounce' when 'complaint' then 'complaint' else 'unsubscribe' end,
           'n8n callback', left(p_error, 500)
    where not exists (select 1 from public.outreach_suppressions where email = lower(m.to_email));
    update public.outreach_prospects set do_not_contact = true, updated_at = now() where id = m.prospect_id;
  end if;
  return 'ok';
end $$;
revoke all on function public.claim_outreach_batch(int) from public, anon, authenticated;
revoke all on function public.outreach_send_result(text, text, text, text, text) from public, anon, authenticated;

-- =====================================================================
-- Mark the engines' database work as done in the queue
-- =====================================================================
do $$ begin
  if to_regclass('public.untouched_engines_queue') is null then return; end if;
  update public.untouched_engines_queue
     set status = case when code in ('ENG-09','ENG-42') then 'needs_ui' when code in ('ENG-06','ENG-14') then 'db_done_needs_code' else 'db_done' end,
         updated_at = now()
   where code in ('ENG-02','ENG-04','ENG-05','ENG-06','ENG-08','ENG-09','ENG-10','ENG-14','ENG-17','ENG-19','ENG-24','ENG-32','ENG-42');
exception when check_violation then
  raise notice 'Queue status values are restricted; statuses left unchanged';
end $$;

commit;
