begin;
create or replace function public.save_estimate(p_estimate uuid, p_header jsonb, p_lines jsonb)
returns void language plpgsql security invoker set search_path = public, pg_temp as 
$$
body
$$
declare v_estimate public.estimate_headers%rowtype; v_assignments text; v_insert_cols text; v_select_cols text;
begin
  if jsonb_typeof(p_header) is distinct from 
'
object
'
 then raise exception 
'
Estimate details must be an object
'
 using errcode = 
'
22023
'
; end if;
  if jsonb_typeof(p_lines) is distinct from 
'
array
'
 or jsonb_array_length(p_lines) > 2000 then raise exception 
'
An estimate can have up to 1000 lines
'
 using errcode = 
'
22023
'
; end if;
  select h.* into v_estimate from public.estimate_headers h where h.id = p_estimate for update;
  if not found then raise exception 
'
Estimate not found
'
 using errcode = 
'
P0002
'
; end if;
  if v_estimate.status <> 
'
draft
'
 then raise exception 
'
Only a draft estimate can be changed
'
 using errcode = 
'
P0001
'
; end if;
  select string_agg(format(
'
%1
$
I = (jsonb_populate_record(null::public.estimate_headers, 
$
1)).%1
$
I
'
, col.column_name), 
'
, 
'
) into v_assignments from information_schema.columns col where col.table_schema = 
'
public
'
 and col.table_name = 
'
estimate_headers
'
 and col.column_name = any(array[
'
title
'
,
'
scope
'
,
'
terms
'
,
'
client_name
'
,
'
client_address
'
,
'
bid_due
'
,
'
labour_rate
'
,
'
markup_percentage
'
,
'
tax_pct
'
,
'
tax2_pct
'
,
'
contingency_pct
'
,
'
overhead_pct
'
,
'
inclusions
'
,
'
exclusions
'
]) and p_header ? col.column_name;
  if v_assignments is not null then execute format(
'
update public.estimate_headers set %s where id = 
$
2
'
, v_assignments) using p_header, p_estimate; end if;
  delete from public.estimate_lines where estimate_id = p_estimate;
  select string_agg(format(
'
%1
$
I
'
, col.column_name), 
'
, 
'
 order by col.ordinal_position), string_agg(case col.column_name when 
'
company_id
'
 then format(
'
%L::uuid
'
, v_estimate.company_id) when 
'
estimate_id
'
 then format(
'
%L::uuid
'
, p_estimate) when 
'
position
'
 then 
'
row_number() over (order by coalesce(l.position, 2147483647), l.ord)::integer
'
 when 
'
item_type
'
 then 
'
coalesce(nullif(trim(l.item_type), 
$$''$$
), 
'
material
'
)
'
 when 
'
description
'
 then 
'
coalesce(l.description, 
$$''$$
)
'
 when 
'
unit
'
 then 
'
coalesce(nullif(trim(l.unit), 
$$''$$
), 
'
ea
'
)
'
 when 
'
quantity
'
 then 
'
coalesce(l.quantity, 0)::numeric
'
 when 
'
unit_cost
'
 then 
'
coalesce(l.unit_cost, 0)::numeric
'
 when 
'
markup
'
 then 
'
coalesce(l.markup, 0)::numeric
'
 when 
'
total
'
 then 
'
coalesce(l.total, 0)::numeric
'
 when 
'
group_label
'
 then 
'
l.group_label
'
 when 
'
is_optional
'
 then 
'
coalesce(l.is_optional, false)
'
 when 
'
material_id
'
 then 
'
l.material_id
'
 end, 
'
, 
'
 order by col.ordinal_position) into v_insert_cols, v_select_cols from information_schema.columns col where col.table_schema = 
'
public
'
 and col.table_name = 
'
estimate_lines
'
 and col.is_generated = 
'
NEVER
'
 and col.column_name = any(array[
'
company_id
'
,
'
estimate_id
'
,
'
position
'
,
'
item_type
'
,
'
description
'
,
'
unit
'
,
'
quantity
'
,
'
unit_cost
'
,
'
markup
'
,
'
total
'
,
'
group_label
'
,
'
is_optional
'
,
'
material_id
'
]);
  if v_insert_cols is not null and jsonb_array_length(p_lines) > 0 then execute format(
'
insert into public.estimate_lines (%s) select %s from jsonb_to_recordset(
$
1) with ordinality as l(position integer, item_type text, description text, unit text, quantity numeric, unit_cost numeric, markup numeric, total numeric, group_label text, is_optional boolean, material_id uuid)
'
, v_insert_cols, v_select_cols) using p_lines; end if;
end 
$$
body
$$
;
revoke all on function public.save_estimate(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_estimate(uuid, jsonb, jsonb) to authenticated, service_role;
notify pgrst, 
'
reload schema
'
;
commit;