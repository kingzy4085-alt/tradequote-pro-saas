CREATE OR REPLACE FUNCTION public.set_proposal_status(p_proposal uuid, p_status text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p public.proposal_headers;
begin
  select * into p from public.proposal_headers where id = p_proposal for update;
  if not found then raise exception 'proposal not found'; end if;
  if p_status = 'sent'     and p.status <> 'pending'              then raise exception 'proposal is %, cannot mark sent', p.status; end if;
  if p_status in ('accepted','declined') and p.status not in ('pending','sent') then raise exception 'proposal is % already decided', p.status; end if;
  if p_status not in ('sent','accepted','declined','expired') then raise exception 'invalid status'; end if;
  update public.proposal_headers set status = p_status,
     sent_at = case when p_status = 'sent' then now() else sent_at end,
     decided_at = case when p_status in ('accepted','declined') then now() else decided_at end
   where id = p.id;
  if p_status = 'accepted' then update public.estimate_headers set status = 'approved' where id = p.estimate_id;
  elsif p_status = 'declined' then update public.estimate_headers set status = 'rejected' where id = p.estimate_id; end if;
end $function$;
