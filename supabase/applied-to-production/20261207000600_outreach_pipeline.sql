-- 20261207000600_outreach_pipeline.sql
-- Connects your existing outreach system (campaigns, enrollments, approvals, claim_step, record_result, halt)
-- to n8n + Brevo. Adds: rendering with CASL footer, a due-batch feed for n8n, bulk first-contact approval.
-- Safe to run more than once.

begin;

-- n8n uses the existing outreach_record_result / outreach_halt, so the shortcut result function is retired
drop function if exists public.outreach_send_result(text, text, text, text, text);
drop function if exists public.claim_outreach_batch(int);

-- Render one step for one enrollment: subject, plain-text body with CASL footer, and the content hash
create or replace function public.outreach_render(p_enrollment_id uuid, p_step_number int)
returns table (to_email text, to_name text, subject text, body_text text, content_hash text, sender_name text)
language plpgsql stable security definer set search_path = '' as $$
declare e public.outreach_enrollments; p public.outreach_prospects; c public.outreach_campaigns; s public.outreach_sequence_steps;
        v_first text; v_body text; v_subj text;
begin
  select * into e from public.outreach_enrollments where id = p_enrollment_id;
  select * into p from public.outreach_prospects where id = e.prospect_id;
  select * into c from public.outreach_campaigns where id = e.campaign_id;
  select * into s from public.outreach_sequence_steps where campaign_id = e.campaign_id and step_number = p_step_number;
  if s.id is null then raise exception 'No step % for this campaign', p_step_number; end if;
  v_first := coalesce(nullif(split_part(btrim(coalesce(p.contact_name,'')), ' ', 1), ''), 'there');
  v_subj := replace(replace(s.subject, '{{company_name}}', coalesce(p.company_name,'your company')), '{{first_name}}', v_first);
  v_body := s.body_text;
  v_body := replace(v_body, '{{first_name}}', v_first);
  v_body := replace(v_body, '{{company_name}}', coalesce(p.company_name, 'your company'));
  v_body := replace(v_body, '{{trade}}', coalesce(p.trade, 'trade'));
  v_body := replace(v_body, '{{province}}', coalesce(p.province, 'your province'));
  -- CASL: sender identity, mailing address, working unsubscribe
  v_body := v_body || E'\n\n--\n' || c.sender_name || E'\n' || c.mailing_address ||
            E'\nYou are receiving this because your business contact details are publicly listed. ' ||
            E'To stop hearing from us, reply "unsubscribe" and we will remove you within 10 business days.';
  to_email := p.email; to_name := p.contact_name; subject := v_subj; body_text := v_body; sender_name := c.sender_name;
  content_hash := encode(extensions.digest(v_subj || E'\n' || v_body, 'sha256'), 'hex');
  return next;
end $$;

-- n8n calls this every run: the enrollments whose next email is due, already rendered. Respects the kill switch and daily cap.
create or replace function public.outreach_due_batch(p_limit int default 10)
returns table (enrollment_id uuid, step_number int, to_email text, to_name text, subject text, body_text text, content_hash text, sender_name text)
language plpgsql security definer set search_path = '' as $$
declare s public.outreach_settings; v_today int; v_room int; r record;
begin
  select * into s from public.outreach_settings where id;
  if s.id is null or not s.sending_enabled then return; end if;
  select count(*) into v_today from public.outreach_messages
   where (status = 'sent' and sent_at >= date_trunc('day', now() at time zone 'America/Regina') at time zone 'America/Regina')
      or (status = 'queued' and created_at > now() - interval '1 hour');
  v_room := greatest(0, least(p_limit, s.daily_cap - v_today));
  if v_room = 0 then return; end if;
  for r in
    select e.id, e.current_step + 1 as next_step
    from public.outreach_enrollments e
    join public.outreach_campaigns c on c.id = e.campaign_id and c.status = 'active'
    join public.outreach_prospects p on p.id = e.prospect_id and not p.do_not_contact and p.verification_status = 'verified'
    where e.status = 'active' and e.next_step_due_at <= now()
      and public.outreach_suppression_reason(p.email) is null
      and (e.current_step > 0 or exists (select 1 from public.outreach_approvals a where a.enrollment_id = e.id and a.step_number = 1 and a.revoked_at is null))
    order by e.next_step_due_at
    limit v_room
  loop
    return query select r.id, r.next_step, x.to_email, x.to_name, x.subject, x.body_text, x.content_hash, x.sender_name
                 from public.outreach_render(r.id, r.next_step) x;
  end loop;
end $$;

-- Your approval of a campaign's first email for every enrolled, verified prospect (you review the template once, then run this)
create or replace function public.outreach_approve_campaign(p_campaign_id uuid, p_approved_by text)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_n int := 0; v_hash text;
begin
  if coalesce(btrim(p_approved_by),'') = '' then raise exception 'Say who is approving'; end if;
  for r in
    select e.id from public.outreach_enrollments e
    join public.outreach_prospects p on p.id = e.prospect_id
    where e.campaign_id = p_campaign_id and e.status = 'active' and e.current_step = 0
      and p.verification_status = 'verified' and not p.do_not_contact
      and not exists (select 1 from public.outreach_approvals a where a.enrollment_id = e.id and a.step_number = 1 and a.revoked_at is null)
  loop
    select content_hash into v_hash from public.outreach_render(r.id, 1);
    perform public.outreach_approve_first_contact(r.id, v_hash, p_approved_by);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke all on function public.outreach_render(uuid, int) from public, anon, authenticated;
revoke all on function public.outreach_due_batch(int) from public, anon, authenticated;
revoke all on function public.outreach_approve_campaign(uuid, text) from public, anon, authenticated;

-- Keep outreach OFF until you finish the checklist
update public.outreach_settings set sending_enabled = false;

commit;
