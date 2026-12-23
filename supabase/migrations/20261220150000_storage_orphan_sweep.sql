-- Storage orphan sweep: read-only inventory functions. NOT APPLIED by this change; applying
-- this migration, and any later file removal, are separate steps gated on Kyle's approval
-- of a dry-run report plus a verified backup (docs/storage-orphan-sweep.md).
--
-- Why: once a parent record is deleted and its record_attachments row is gone, a leftover
-- file in the attachments bucket is invisible to the app and undeletable through it
-- (Lane AK / PR #134 closure blind spot; company closure also does not list attachments).
-- The same shape exists for job-photos (photos jsonb arrays) and company-logos
-- (companies.logo_path). These functions only report; nothing here deletes anything.
--
-- Safety: execute is service-role only. Signed/locked record files are protected-referenced
-- and never candidates. Unreferenced files whose company no longer exists are
-- protected-unknown (closure leaves signed-record files behind on purpose), never
-- candidates. Candidates must also be older than the grace period (default 30 days).

create or replace function public.storage_referenced_paths()
returns table (bucket_id text, path text, source text, company_id uuid, protected boolean)
language sql
stable
set search_path = public, pg_temp
as $$
  select 'attachments', a.path, 'record_attachments', a.company_id, false
    from public.record_attachments a
  union all
  select 'job-photos', p, 'daily_logs.photos', d.company_id, d.signed_at is not null
    from public.daily_logs d,
         lateral jsonb_array_elements_text(case when jsonb_typeof(d.photos) = 'array' then d.photos else '[]'::jsonb end) as p
  union all
  select 'job-photos', p, 'tailgate_logs.photos', t.company_id,
         (case when jsonb_typeof(t.signatures) = 'array' then jsonb_array_length(t.signatures) else 0 end)
         + (case when jsonb_typeof(t.reopen_log) = 'array' then jsonb_array_length(t.reopen_log) else 0 end) > 0
    from public.tailgate_logs t,
         lateral jsonb_array_elements_text(case when jsonb_typeof(t.photos) = 'array' then t.photos else '[]'::jsonb end) as p
  union all
  select 'job-photos', p, 'safety_inspections.photos', s.company_id,
         (case when jsonb_typeof(s.signatures) = 'array' then jsonb_array_length(s.signatures) else 0 end)
         + (case when jsonb_typeof(s.reopen_log) = 'array' then jsonb_array_length(s.reopen_log) else 0 end) > 0
    from public.safety_inspections s,
         lateral jsonb_array_elements_text(case when jsonb_typeof(s.photos) = 'array' then s.photos else '[]'::jsonb end) as p
  union all
  select 'job-photos', p, 'loto_permits.photos', l.company_id,
         (case when jsonb_typeof(l.signatures) = 'array' then jsonb_array_length(l.signatures) else 0 end)
         + (case when jsonb_typeof(l.reopen_log) = 'array' then jsonb_array_length(l.reopen_log) else 0 end) > 0
    from public.loto_permits l,
         lateral jsonb_array_elements_text(case when jsonb_typeof(l.photos) = 'array' then l.photos else '[]'::jsonb end) as p
  union all
  select 'company-logos', c.logo_path, 'companies.logo_path', c.id, false
    from public.companies c
   where c.logo_path is not null
$$;

-- One row per storage object in every bucket (unknown buckets are reported, never swept),
-- classified exactly as lib/storage-orphan-sweep.ts classifies the same inventory.
-- plpgsql so the body is not column-checked at creation time against test stubs that lack
-- storage.objects.created_at/metadata; both columns exist in real Supabase storage.
create or replace function public.storage_orphan_report(p_grace_days integer default 30, p_now timestamptz default now())
returns table (bucket_id text, path text, classification text, reason text, age_days integer, size_bytes bigint, referenced_by text[])
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if p_grace_days is null or p_grace_days < 0 then
    raise exception 'grace days must be a non-negative number';
  end if;
  return query
  with refs as (
    select r.bucket_id, r.path,
           bool_or(r.protected) as any_protected,
           array_agg(distinct r.source) as sources
      from public.storage_referenced_paths() r
     group by r.bucket_id, r.path
  ),
  objects as (
    select o.bucket_id, o.name as path, o.created_at,
           case when o.metadata ->> 'size' ~ '^[0-9]+$' then (o.metadata ->> 'size')::bigint end as size_bytes,
           case
             when o.bucket_id = 'attachments'
               and o.name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(drawings|documents|site-vault)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
               then split_part(o.name, '/', 1)::uuid
             when o.bucket_id = 'job-photos'
               and o.name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(daily-logs|loto-permits|tailgate-logs|safety-inspections)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
               then split_part(o.name, '/', 1)::uuid
             when o.bucket_id = 'company-logos'
               and o.name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9_-]{0,99}\.(png|jpg|jpeg)$'
               then split_part(o.name, '/', 1)::uuid
           end as company_id
      from storage.objects o
  )
  select o.bucket_id, o.path,
         case
           when o.bucket_id not in ('job-photos', 'attachments', 'company-logos') then 'unknown-bucket'
           when r.any_protected then 'protected-referenced'
           when r.sources is not null then 'referenced'
           when o.company_id is null then 'malformed-path'
           when not exists (select 1 from public.companies c where c.id = o.company_id) then 'protected-unknown'
           when o.created_at is null or p_now - o.created_at < make_interval(days => p_grace_days) then 'orphan-young'
           else 'orphan-candidate'
         end,
         case
           when o.bucket_id not in ('job-photos', 'attachments', 'company-logos') then 'Bucket is outside the inventoried set; never swept.'
           when r.any_protected then 'Referenced by a signed/locked record; never swept.'
           when r.sources is not null then 'Referenced by a database row.'
           when o.company_id is null then 'Path does not match the shape the app writes; manual review only.'
           when not exists (select 1 from public.companies c where c.id = o.company_id)
             then 'Company no longer exists; may be signed-record evidence left by closure. Manual review only.'
           when o.created_at is null then 'Age unknown; held until a dated inventory proves it past the grace period.'
           when p_now - o.created_at < make_interval(days => p_grace_days) then 'Inside the grace period.'
           else 'Unreferenced, company still exists, and older than the grace period.'
         end,
         case when o.created_at is null then null else floor(extract(epoch from p_now - o.created_at) / 86400)::integer end,
         o.size_bytes,
         coalesce(r.sources, array[]::text[])
    from objects o
    left join refs r on r.bucket_id = o.bucket_id and r.path = o.path
   order by o.bucket_id, o.path;
end $$;

-- The reverse inventory: database rows pointing at files storage does not hold.
-- Report-only; repairing rows is separate work and never part of a sweep.
create or replace function public.storage_dangling_references()
returns table (bucket_id text, path text, source text, protected boolean)
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  return query
  select r.bucket_id, r.path, r.source, r.protected
    from public.storage_referenced_paths() r
   where not exists (select 1 from storage.objects o where o.bucket_id = r.bucket_id and o.name = r.path)
   order by r.bucket_id, r.path, r.source;
end $$;

comment on function public.storage_orphan_report(integer, timestamptz) is
  'Dry-run storage orphan report. Read-only; service-role only. Removal needs Kyle approval of a specific report plus a verified backup; see docs/storage-orphan-sweep.md.';

revoke all on function public.storage_referenced_paths() from public, anon, authenticated;
revoke all on function public.storage_orphan_report(integer, timestamptz) from public, anon, authenticated;
revoke all on function public.storage_dangling_references() from public, anon, authenticated;
grant execute on function public.storage_referenced_paths() to service_role;
grant execute on function public.storage_orphan_report(integer, timestamptz) to service_role;
grant execute on function public.storage_dangling_references() to service_role;
