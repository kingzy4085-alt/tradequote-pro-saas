begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Production Timecards reconcile.
--
-- The problem (Production only). /timecards calls timecard_workers, decide_timecards,
-- export_timecards and timecard_pay, and depends on the guard_timecard trigger, the canonical
-- policies and the pay-column grants from 20261104000100_timecards.sql. Production's migration
-- history lists that file, but the 2026-11-24 schema dump shows none of it was built there:
--   * no timecard functions and no trigger on public.timecards at all;
--   * the legacy policies tc_delete / tc_insert / tc_update / v1_tc_read, which own a card
--     through the legacy user_id column, and a table-level SELECT grant that exposes pay;
--   * lower-case legacy statuses ('open', 'submitted', 'approved', 'rejected') and a status
--     default of 'open', which the canonical trigger refuses;
--   * no created_by default, so the canonical insert policy (created_by = auth.uid()) refuses
--     every card the app saves;
--   * company_users without full_name or email and employees without email or hourly_cost,
--     which the canonical functions read directly; pay rates live in labour_rates by the
--     member's labour_classification;
--   * the legacy job_costing table, whose only labour writer (recalc_job_costing) counts
--     lower-case 'approved' cards and names its tables without a schema while pinned to an
--     empty search_path.
--
-- The fix, on that legacy shape only (company_users or employees lacks a column the canonical
-- functions read). A canonical database is left exactly as 20261104000100 built it.
--   * The canonical functions and trigger, with every optional column read through to_jsonb so
--     an absent column reads as null instead of failing. Same rules as the canonical module:
--     logins and employee records are one person only when they share an email, never by name;
--     pay is frozen on approval; approved and exported cards are locked; foremen can't approve
--     their own cards; project managers and up see pay and export payroll. Two additions that
--     Production needs: the rate falls back to labour_rates by the login's labour
--     classification (set by owners and admins only) before the company default, and the
--     trigger checks the job and employee record belong to the company, because Production has
--     no guard_record_links trigger.
--   * Existing cards made canonical: statuses mapped ('approved' -> Approved, 'rejected' ->
--     Rejected, anything else -> Submitted), the legacy owner (user_id) becomes the worker and
--     the author, blank worker names and job titles filled in, approved cards keep their
--     legacy pay (total_cost becomes labour_cost), and pay and approval fields are cleared on
--     cards that are not approved, as the canonical trigger does on every save.
--   * The canonical policies replace every other policy on public.timecards, and SELECT is
--     granted on every column except hourly_cost, labour_cost and total_cost.
--   * Job costing: an after trigger keeps job_costing.actual_hours / actual_labour equal to the
--     project's approved and exported cards (same company only), which job_cost_rollup
--     (20261124235000) shows on /job-costing. No other job costing column is touched.
--
-- Not destructive: no table, column or row is dropped; the legacy functions are left as they
-- are; only the timecards policies are replaced. Execute on the new functions: authenticated and
-- service_role for the four the app calls, nobody for the internal ones, never anon or public.
-- Safe to run more than once.

do $migration$
declare
  v_columns text;
  r record;
begin
  if to_regclass('public.timecards') is null
     or to_regclass('public.company_users') is null
     or to_regclass('public.employees') is null then
    raise notice 'Timecards reconcile skipped: timecards, company_users or employees is missing.';
    return;
  end if;

  if (
    select count(*)
    from pg_attribute a
    where not a.attisdropped
      and (
        (a.attrelid = 'public.company_users'::regclass and a.attname in ('full_name', 'email'))
        or (a.attrelid = 'public.employees'::regclass and a.attname in ('email', 'hourly_cost'))
      )
  ) = 4 then
    -- Canonical shape: 20261104000100 built the module; nothing here applies.
    return;
  end if;

  ---------------------------------------------------------------------------
  -- Helpers. Internal only: the trigger and the definer functions call them.
  ---------------------------------------------------------------------------

  -- The email a worker's login goes by: their company row, else the login itself.
  execute $create$
    create or replace function public.timecard_login_email(p_company uuid, p_user uuid)
    returns text
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $body$
    declare
      v_email text;
    begin
      select nullif(btrim(to_jsonb(cu) ->> 'email'), '') into v_email
      from public.company_users cu
      where cu.user_id = p_user and cu.company_id = p_company
      limit 1;
      if v_email is null then
        select u.email into v_email from auth.users u where u.id = p_user;
      end if;
      return v_email;
    end
    $body$
  $create$;

  -- A login's display name in this company: full name, else name, else email.
  execute $create$
    create or replace function public.timecard_member_name(p_company uuid, p_user uuid)
    returns text
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $body$
    declare
      v_name text;
    begin
      if p_user is null then
        return null;
      end if;
      select coalesce(
               nullif(btrim(to_jsonb(cu) ->> 'full_name'), ''),
               nullif(btrim(to_jsonb(cu) ->> 'name'), ''),
               nullif(btrim(to_jsonb(cu) ->> 'email'), '')
             ) into v_name
      from public.company_users cu
      where cu.user_id = p_user and cu.company_id = p_company
      limit 1;
      if v_name is null then
        select nullif(btrim(u.email), '') into v_name from auth.users u where u.id = p_user;
      end if;
      return v_name;
    end
    $body$
  $create$;

  -- An employee record's display name in this company: title (what the app shows), else name.
  execute $create$
    create or replace function public.timecard_employee_name(p_company uuid, p_employee uuid)
    returns text
    language sql
    stable
    security definer
    set search_path = ''
    as $body$
      select coalesce(nullif(btrim(to_jsonb(e) ->> 'title'), ''), nullif(btrim(to_jsonb(e) ->> 'name'), ''))
      from public.employees e
      where e.id = p_employee and e.company_id = p_company
    $body$
  $create$;

  -- The pay rate for a card: the employee's own rate, else (Production) the login's labour
  -- classification rate, else the company's default labour rate. A login is never matched to
  -- an employee by name: people choose the name on their own login.
  execute $create$
    create or replace function public.timecard_rate(p_company uuid, p_employee uuid, p_user uuid, p_name text)
    returns numeric
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $body$
    declare
      v_rate numeric;
      v_matches integer;
      v_email text;
      v_class text;
    begin
      if p_employee is not null then
        select nullif(to_jsonb(e) ->> 'hourly_cost', '')::numeric into v_rate
        from public.employees e
        where e.id = p_employee and e.company_id = p_company;
      elsif p_user is not null then
        v_email := lower(public.timecard_login_email(p_company, p_user));
        select nullif(to_jsonb(e) ->> 'hourly_cost', '')::numeric into v_rate
        from public.employees e
        where e.company_id = p_company
          and v_email is not null
          and lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = v_email
          and nullif(to_jsonb(e) ->> 'hourly_cost', '') is not null
        order by e.created_at, e.id
        limit 1;
      else
        select count(*), max(nullif(to_jsonb(e) ->> 'hourly_cost', '')::numeric) into v_matches, v_rate
        from public.employees e
        where e.company_id = p_company
          and lower(btrim(coalesce(nullif(btrim(to_jsonb(e) ->> 'title'), ''), to_jsonb(e) ->> 'name'))) = lower(btrim(p_name));
        if v_matches <> 1 then
          v_rate := null;
        end if;
      end if;

      if (v_rate is null or v_rate <= 0) and p_user is not null and to_regclass('public.labour_rates') is not null then
        select nullif(btrim(to_jsonb(cu) ->> 'labour_classification'), '') into v_class
        from public.company_users cu
        where cu.user_id = p_user and cu.company_id = p_company
        limit 1;
        if v_class is not null then
          select lr.hourly_rate + coalesce(lr.burden_rate, 0) into v_rate
          from public.labour_rates lr
          where lr.company_id = p_company and lower(btrim(lr.classification)) = lower(v_class)
            and lr.hourly_rate > 0
          order by lr.id
          limit 1;
        end if;
      end if;

      if v_rate is null or v_rate <= 0 then
        select nullif(to_jsonb(c) ->> 'default_labour_rate', '')::numeric into v_rate
        from public.companies c
        where c.id = p_company;
      end if;
      return coalesce(v_rate, 0);
    end
    $body$
  $create$;

  -- Whether these card details point at this person: their login, their name, or an employee
  -- record carrying their email or name. Names are fair here because a match only ever refuses.
  execute $create$
    create or replace function public.timecard_is_own(p_uid uuid, p_company uuid, p_worker uuid, p_employee uuid, p_name text)
    returns boolean
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $body$
    declare
      v_my_name text;
      v_my_email text := lower(public.timecard_login_email(p_company, p_uid));
    begin
      if p_worker = p_uid then
        return true;
      end if;
      select lower(btrim(coalesce(nullif(btrim(to_jsonb(cu) ->> 'full_name'), ''), nullif(btrim(to_jsonb(cu) ->> 'name'), ''))))
        into v_my_name
      from public.company_users cu
      where cu.user_id = p_uid and cu.company_id = p_company
      limit 1;
      return coalesce(lower(btrim(p_name)) = v_my_name, false)
        or exists (
          select 1
          from public.employees e
          where e.id = p_employee
            and e.company_id = p_company
            and (
              lower(btrim(to_jsonb(e) ->> 'title')) = v_my_name
              or lower(btrim(to_jsonb(e) ->> 'name')) = v_my_name
              or lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = v_my_email
            )
        );
    end
    $body$
  $create$;

  ---------------------------------------------------------------------------
  -- The trigger: 20261104000100's guard_timecard, reading optional columns through
  -- to_jsonb, plus the job / employee company check guard_record_links does elsewhere.
  ---------------------------------------------------------------------------
  execute $create$
    create or replace function public.guard_timecard()
    returns trigger
    language plpgsql
    security definer
    set search_path = ''
    as $body$
    declare
      v_uid uuid := auth.uid();
      v_rank integer := coalesce(public.user_rank(), 0);
      v_system boolean := auth.uid() is null;  -- the server's service role or a migration, not a person
      v_old_status text;
      v_was_final boolean;
      v_self boolean;
      v_name text;
      v_mult numeric;
      v_rate numeric;
      v_total numeric;
      v_elsewhere numeric;
      -- Everything the system itself may change on an approved card
      v_fixed text[] := array['status', 'reject_reason', 'hourly_cost', 'labour_cost', 'approved_by', 'approved_by_name', 'approved_at', 'exported_at', 'updated_at', 'created_by'];
    begin
      if tg_op = 'DELETE' then
        if not v_system and old.status in ('Approved', 'Exported') then
          raise exception 'This timecard is approved. Un-approve it before deleting it.' using errcode = 'P0001';
        end if;
        return old;
      end if;

      if tg_op = 'UPDATE' then
        new.updated_at := now();
        new.company_id := old.company_id;
        -- The author is fixed, unless the login it points at has been deleted
        if new.created_by is not null or old.created_by is null
           or exists (select 1 from auth.users u where u.id = old.created_by) then
          new.created_by := old.created_by;
        end if;
      elsif not v_system and new.company_id is distinct from public.user_company_id() then
        raise exception 'That timecard belongs to another company.' using errcode = '42501';
      end if;

      if tg_op = 'INSERT' and new.status is null then
        new.status := 'Submitted';
      end if;
      if new.status not in ('Submitted', 'Approved', 'Rejected', 'Exported') then
        raise exception 'That is not a timecard status.' using errcode = '22023';
      end if;

      v_old_status := case when tg_op = 'INSERT' then 'Submitted' else old.status end;
      v_was_final := tg_op = 'UPDATE' and old.status in ('Approved', 'Exported');

      -- Approved and exported cards change only by moving their status
      if not v_system and v_was_final and (to_jsonb(new) - v_fixed) is distinct from (to_jsonb(old) - v_fixed) then
        raise exception 'This timecard is approved and locked. Un-approve it to make changes.' using errcode = 'P0001';
      end if;

      -- Who the card is for. An electrician's card is always their own.
      if not v_system and v_rank < 2 then
        if tg_op = 'INSERT' then
          new.worker_user_id := v_uid;
          new.employee_id := null;
        else
          new.worker_user_id := old.worker_user_id;
          new.employee_id := old.employee_id;
          new.employee_name := old.employee_name;
        end if;
      elsif not v_was_final then
        -- Moving a card to a different person takes it off the old one, whichever side was picked
        if tg_op = 'UPDATE' and new.employee_id is distinct from old.employee_id
           and new.worker_user_id is not distinct from old.worker_user_id then
          new.worker_user_id := null;
        elsif tg_op = 'UPDATE' and new.worker_user_id is distinct from old.worker_user_id
           and new.employee_id is not distinct from old.employee_id and new.worker_user_id is not null then
          new.employee_id := null;
        end if;
        if new.worker_user_id is null and new.employee_id is not null then
          select cu.user_id into new.worker_user_id
          from public.employees e
          join public.company_users cu
            on cu.company_id = e.company_id
           and public.role_rank(cu.role) >= 1
           and lower(nullif(btrim(to_jsonb(cu) ->> 'email'), '')) = lower(nullif(btrim(to_jsonb(e) ->> 'email'), ''))
          where e.id = new.employee_id and e.company_id = new.company_id
          limit 1;
        elsif new.worker_user_id is not null and (tg_op = 'INSERT' or new.worker_user_id is distinct from old.worker_user_id)
          and not exists (
            select 1 from public.company_users cu
            where cu.user_id = new.worker_user_id and cu.company_id = new.company_id and public.role_rank(cu.role) >= 1
          ) then
          raise exception 'Pick the worker from the list.' using errcode = '22023';
        end if;
      end if;

      -- A picked worker's card carries their real name, so the board and the payroll file can't
      -- credit the hours to someone else. Only a card with nobody picked keeps a typed name.
      if not v_was_final and (tg_op = 'INSERT' or v_rank >= 2 or v_system) then
        if new.worker_user_id is not null then
          v_name := public.timecard_member_name(new.company_id, new.worker_user_id);
        elsif new.employee_id is not null then
          v_name := public.timecard_employee_name(new.company_id, new.employee_id);
        end if;
        new.employee_name := coalesce(v_name, new.employee_name);
      end if;

      -- A foreman can't write himself off a card that is his, in one update or in two
      if not v_system and v_rank = 2 and tg_op = 'UPDATE' and not v_was_final
         and (new.worker_user_id is distinct from old.worker_user_id
              or new.employee_id is distinct from old.employee_id
              or (new.worker_user_id is null and new.employee_id is null and new.employee_name is distinct from old.employee_name))
         and public.timecard_is_own(v_uid, old.company_id, old.worker_user_id, old.employee_id, old.employee_name) then
        raise exception 'This is your own timecard. Ask a project manager to change who it is for.' using errcode = 'P0001';
      end if;

      -- A date is what puts a card on the weekly board and in a payroll file
      if new.work_date is null then
        if tg_op = 'INSERT' then
          new.work_date := current_date;
        elsif old.work_date is null then
          new.work_date := old.created_at::date;
        else
          raise exception 'Pick a date for this timecard.' using errcode = '22023';
        end if;
      end if;

      -- Hours: checked when they could have changed and whenever a card is approved
      if tg_op = 'INSERT' or new.status in ('Approved', 'Exported') and not v_was_final
         or new.regular_hours is distinct from old.regular_hours or new.overtime_hours is distinct from old.overtime_hours then
        new.regular_hours := round(coalesce(new.regular_hours, 0), 2);
        new.overtime_hours := round(coalesce(new.overtime_hours, 0), 2);
        v_total := new.regular_hours + new.overtime_hours;
        if new.regular_hours < 0 or new.overtime_hours < 0 then
          raise exception 'Hours cannot be negative.' using errcode = '22023';
        elsif v_total <= 0 then
          raise exception 'Enter the hours worked.' using errcode = '22023';
        elsif v_total > 24 then
          raise exception 'A timecard cannot be more than 24 hours in one day.' using errcode = '22023';
        end if;
      end if;

      -- Status moves
      if not v_system and new.status is distinct from v_old_status then
        if new.status = 'Exported' then
          if v_old_status <> 'Approved' or v_rank < 3 then
            raise exception 'Only a project manager or above can export approved timecards.' using errcode = 'P0001';
          end if;
        elsif v_old_status = 'Exported' then
          if new.status <> 'Approved' or v_rank < 3 then
            raise exception 'Only a project manager or above can reopen an exported timecard, and it goes back to Approved.' using errcode = 'P0001';
          end if;
        elsif new.status in ('Approved', 'Rejected') or v_old_status = 'Approved' then
          if v_rank < 2 then
            raise exception 'Only a foreman or above can approve or reject timecards.' using errcode = 'P0001';
          end if;
          if v_rank < 3 then
            -- A card with no worker picked counts as its author's own
            v_self := (new.worker_user_id is null and new.employee_id is null and new.created_by = v_uid)
              or public.timecard_is_own(v_uid, new.company_id, new.worker_user_id, new.employee_id, new.employee_name);
            if coalesce(v_self, false) then
              raise exception 'You cannot approve your own timecard. Ask a project manager.' using errcode = 'P0001';
            end if;
          end if;
        end if;
      end if;

      -- The same limit across one person's cards for the day, so a repeated entry can't double
      -- their hours. A rejected card doesn't count. A typed name isn't a person we can identify.
      if not v_system and not v_was_final and new.status <> 'Rejected'
         and (new.worker_user_id is not null or new.employee_id is not null)
         and (tg_op = 'INSERT' or old.status = 'Rejected' or new.status = 'Approved'
              or new.work_date is distinct from old.work_date
              or new.worker_user_id is distinct from old.worker_user_id
              or new.employee_id is distinct from old.employee_id
              or new.regular_hours is distinct from old.regular_hours
              or new.overtime_hours is distinct from old.overtime_hours) then
        perform pg_advisory_xact_lock(hashtextextended(new.company_id::text || new.work_date::text, 0));
        select coalesce(sum(coalesce(t.regular_hours, 0) + coalesce(t.overtime_hours, 0)), 0) into v_elsewhere
        from public.timecards t
        where t.company_id = new.company_id and t.work_date = new.work_date and t.status <> 'Rejected' and t.id <> new.id
          and (t.worker_user_id = new.worker_user_id or t.employee_id = new.employee_id);
        if v_elsewhere + coalesce(new.regular_hours, 0) + coalesce(new.overtime_hours, 0) > 24 then
          raise exception '% already has % hours on %. One person cannot have more than 24 hours in one day.',
            new.employee_name, trim_scale(v_elsewhere), new.work_date using errcode = '22023';
        end if;
      end if;

      -- The login and the employee record have to be one person, or nobody knows whose rate this
      -- is. Same email is the only proof: a name is whatever someone typed on their own login.
      if not v_system and new.status = 'Approved' and not v_was_final
         and new.worker_user_id is not null and new.employee_id is not null
         and not exists (
           select 1 from public.employees e
           where e.id = new.employee_id and e.company_id = new.company_id
             and lower(nullif(btrim(to_jsonb(e) ->> 'email'), '')) = lower(public.timecard_login_email(new.company_id, new.worker_user_id))
         ) then
        raise exception 'The worker and the employee record on this timecard are different people. Pick the worker again.' using errcode = 'P0001';
      end if;

      -- What approval records. A client can't set any of this.
      if new.status in ('Approved', 'Exported') then
        if v_was_final then
          new.hourly_cost := old.hourly_cost;
          new.labour_cost := old.labour_cost;
          new.approved_by := old.approved_by;
          new.approved_by_name := old.approved_by_name;
          new.approved_at := old.approved_at;
        else
          select c.overtime_multiplier into v_mult from public.companies c where c.id = new.company_id;
          v_rate := public.timecard_rate(new.company_id, new.employee_id, new.worker_user_id, new.employee_name);
          new.hourly_cost := round(v_rate, 2);
          new.labour_cost := round(new.regular_hours * v_rate + new.overtime_hours * v_rate * coalesce(v_mult, 1.5), 2);
          new.approved_by := v_uid;
          new.approved_by_name := public.timecard_member_name(new.company_id, v_uid);
          new.approved_at := now();
        end if;
        new.exported_at := case when new.status = 'Approved' then null
                                when tg_op = 'UPDATE' and old.status = 'Exported' then old.exported_at
                                else now() end;
        new.reject_reason := null;
      else
        new.hourly_cost := null;
        new.labour_cost := null;
        new.approved_by := null;
        new.approved_by_name := null;
        new.approved_at := null;
        new.exported_at := null;
        new.reject_reason := case when new.status = 'Rejected' then left(nullif(btrim(new.reject_reason), ''), 500) end;
      end if;

      -- The job and the employee record have to be this company's (Production has no
      -- guard_record_links trigger to check them).
      if new.project_id is not null and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id)
         and not exists (select 1 from public.projects p where p.id = new.project_id and p.company_id = new.company_id) then
        raise exception 'The project you picked could not be found in your company.' using errcode = '22023';
      end if;
      if new.employee_id is not null and (tg_op = 'INSERT' or new.employee_id is distinct from old.employee_id)
         and not exists (select 1 from public.employees e where e.id = new.employee_id and e.company_id = new.company_id) then
        raise exception 'The employee you picked could not be found in your company.' using errcode = '22023';
      end if;

      -- Production's legacy owner column (its alerts policy reads it) always follows the worker,
      -- so nobody can point a card's alerts at someone else
      new := jsonb_populate_record(new, jsonb_build_object('user_id', new.worker_user_id));

      return new;
    end
    $body$
  $create$;

  ---------------------------------------------------------------------------
  -- The four functions the app calls, as in 20261104000100.
  ---------------------------------------------------------------------------

  -- Approve, reject, un-approve or reopen a batch. Runs as the caller, so row security and
  -- the trigger decide. A card the caller can't decide is reported and skipped.
  execute $create$
    create or replace function public.decide_timecards(p_ids uuid[], p_action text, p_reason text default null)
    returns jsonb
    language plpgsql
    security invoker
    set search_path = ''
    as $body$
    declare
      v_target text;
      v_from text[];
      v_card record;
      v_done integer := 0;
      v_skipped jsonb := '[]'::jsonb;
    begin
      case p_action
        when 'approve' then v_target := 'Approved'; v_from := array['Submitted', 'Rejected'];
        when 'reject' then v_target := 'Rejected'; v_from := array['Submitted', 'Approved'];
        when 'unapprove' then v_target := 'Submitted'; v_from := array['Approved'];
        when 'reopen' then v_target := 'Approved'; v_from := array['Exported'];
        else raise exception 'Unknown action.' using errcode = '22023';
      end case;
      if coalesce(array_length(p_ids, 1), 0) > 500 then
        raise exception 'Up to 500 timecards at a time.' using errcode = '22023';
      end if;

      for v_card in
        select t.id, t.employee_name from public.timecards t where t.id = any(p_ids) and t.status = any(v_from)
      loop
        begin
          update public.timecards t
          set status = v_target, reject_reason = case when v_target = 'Rejected' then p_reason else t.reject_reason end
          where t.id = v_card.id;
          if found then
            v_done := v_done + 1;
          end if;
        exception when sqlstate 'P0001' or sqlstate '22023' then
          v_skipped := v_skipped || jsonb_build_object('id', v_card.id, 'worker', v_card.employee_name, 'reason', sqlerrm);
        end;
      end loop;
      return jsonb_build_object('done', v_done, 'skipped', v_skipped);
    end
    $body$
  $create$;

  -- Moves a pay period's approved cards to Exported in one step and returns them, or with
  -- p_again returns the ones already exported. The file holds pay, so the rank and company
  -- checks here are the only ones; the trigger still runs on every card it moves.
  execute $create$
    create or replace function public.export_timecards(p_from date, p_to date, p_again boolean default false)
    returns jsonb
    language plpgsql
    security definer
    set search_path = ''
    as $body$
    declare
      v_company uuid := public.user_company_id();
      v_rows jsonb;
    begin
      if coalesce(public.user_rank(), 0) < 3 then
        raise exception 'Only a project manager or above can export payroll.' using errcode = '42501';
      end if;
      if p_again then
        select coalesce(jsonb_agg(to_jsonb(t) order by t.employee_name, t.work_date), '[]'::jsonb) into v_rows
        from public.timecards t where t.company_id = v_company and t.status = 'Exported' and t.work_date between p_from and p_to;
      else
        if not public.company_can_write() then
          raise exception 'Your trial or subscription has ended.' using errcode = '42501';
        end if;
        with moved as (
          update public.timecards t set status = 'Exported'
          where t.company_id = v_company and t.status = 'Approved' and t.work_date between p_from and p_to
          returning t.*
        )
        select coalesce(jsonb_agg(to_jsonb(m) order by m.employee_name, m.work_date), '[]'::jsonb) into v_rows from moved m;
      end if;
      return v_rows;
    end
    $body$
  $create$;

  -- The frozen pay on these cards, for a project manager or above in this company.
  execute $create$
    create or replace function public.timecard_pay(p_ids uuid[])
    returns jsonb
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $body$
    declare
      v_rows jsonb;
    begin
      if coalesce(public.user_rank(), 0) < 3 then
        raise exception 'Only a project manager or above can see pay.' using errcode = '42501';
      end if;
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'hourly_cost', t.hourly_cost, 'labour_cost', t.labour_cost)), '[]'::jsonb) into v_rows
      from public.timecards t where t.company_id = public.user_company_id() and t.id = any(p_ids);
      return v_rows;
    end
    $body$
  $create$;

  revoke execute on function
    public.timecard_login_email(uuid, uuid),
    public.timecard_member_name(uuid, uuid),
    public.timecard_employee_name(uuid, uuid),
    public.timecard_rate(uuid, uuid, uuid, text),
    public.timecard_is_own(uuid, uuid, uuid, uuid, text),
    public.guard_timecard()
  from public, anon, authenticated;
  revoke execute on function
    public.decide_timecards(uuid[], text, text),
    public.export_timecards(date, date, boolean),
    public.timecard_pay(uuid[])
  from public, anon;
  grant execute on function
    public.decide_timecards(uuid[], text, text),
    public.export_timecards(date, date, boolean),
    public.timecard_pay(uuid[])
  to authenticated, service_role;

  ---------------------------------------------------------------------------
  -- Existing cards, before the trigger is attached.
  ---------------------------------------------------------------------------
  alter table public.timecards disable trigger user;

  update public.timecards
  set status = case lower(btrim(coalesce(status, '')))
                 when 'approved' then 'Approved'
                 when 'exported' then 'Exported'
                 when 'rejected' then 'Rejected'
                 else 'Submitted'
               end
  where status is null or status not in ('Submitted', 'Approved', 'Rejected', 'Exported');

  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.timecards'::regclass and attname = 'user_id' and not attisdropped
  ) then
    -- The legacy owner is the person the card is for, and its author
    execute $sql$
      update public.timecards t
      set worker_user_id = t.user_id
      where t.worker_user_id is null
        and t.user_id is not null
        and exists (
          select 1 from public.company_users cu
          where cu.user_id = t.user_id and cu.company_id = t.company_id and public.role_rank(cu.role) >= 1
        )
    $sql$;
    execute $sql$
      update public.timecards t
      set created_by = t.user_id
      where t.created_by is null
        and t.user_id is not null
        and exists (select 1 from auth.users u where u.id = t.user_id)
    $sql$;
    execute $sql$
      update public.timecards t
      set user_id = t.worker_user_id
      where t.user_id is null and t.worker_user_id is not null
    $sql$;
  end if;

  update public.timecards set work_date = created_at::date where work_date is null;

  update public.timecards t
  set employee_name = coalesce(
        public.timecard_member_name(t.company_id, t.worker_user_id),
        public.timecard_employee_name(t.company_id, t.employee_id),
        'Crew member'
      )
  where t.employee_name is null or btrim(t.employee_name) = '';

  update public.timecards t
  set title = left(coalesce(
        (
          select coalesce(
                   nullif(btrim(to_jsonb(p) ->> 'title'), ''),
                   nullif(btrim(to_jsonb(p) ->> 'project_name'), ''),
                   nullif(btrim(to_jsonb(p) ->> 'name'), '')
                 )
          from public.projects p
          where p.id = t.project_id and p.company_id = t.company_id
        ),
        nullif(btrim(to_jsonb(t) ->> 'project'), ''),
        nullif(btrim(to_jsonb(t) ->> 'name'), ''),
        'Timecard'
      ), 300)
  where t.title is null or btrim(t.title) = '';

  if exists (
    select 1 from pg_attribute
    where attrelid = 'public.timecards'::regclass and attname = 'total_cost' and not attisdropped
  ) then
    -- Legacy approvals froze their pay in total_cost
    execute $sql$
      update public.timecards t
      set labour_cost = t.total_cost
      where t.labour_cost is null and t.total_cost is not null and t.status in ('Approved', 'Exported')
    $sql$;
  end if;

  -- An approved card whose pay was never worked out (the legacy approval functions could not
  -- run here) gets it now, as approval would have: the rate rules above and the overtime
  -- multiplier. Otherwise it would lock at $0 in payroll and job costing.
  update public.timecards t
  set hourly_cost = round(x.rate, 2),
      labour_cost = round(coalesce(t.regular_hours, 0) * x.rate
                          + coalesce(t.overtime_hours, 0) * x.rate * coalesce(x.mult, 1.5), 2)
  from (
    select t2.id,
           public.timecard_rate(t2.company_id, t2.employee_id, t2.worker_user_id, t2.employee_name) as rate,
           c.overtime_multiplier as mult
    from public.timecards t2
    left join public.companies c on c.id = t2.company_id
  ) x
  where x.id = t.id
    and t.status in ('Approved', 'Exported')
    and coalesce(t.labour_cost, 0) = 0
    and coalesce(t.regular_hours, 0) + coalesce(t.overtime_hours, 0) > 0;

  update public.timecards t
  set approved_by_name = public.timecard_member_name(t.company_id, t.approved_by)
  where t.approved_by is not null
    and (t.approved_by_name is null or btrim(t.approved_by_name) = '')
    and t.status in ('Approved', 'Exported');

  -- Only approved and exported cards carry pay and approval, as the trigger keeps it
  update public.timecards
  set hourly_cost = null, labour_cost = null, approved_by = null, approved_by_name = null, approved_at = null, exported_at = null
  where status in ('Submitted', 'Rejected')
    and (hourly_cost is not null or labour_cost is not null or approved_by is not null
         or approved_by_name is not null or approved_at is not null or exported_at is not null);

  alter table public.timecards enable trigger user;

  -- Canonical defaults and the columns the board can't do without
  alter table public.timecards
    alter column created_by set default auth.uid(),
    alter column company_id set default public.user_company_id(),
    alter column status drop default,
    alter column status set not null,
    alter column title set not null,
    alter column employee_name set not null;

  drop trigger if exists timecards_updated on public.timecards;
  drop trigger if exists timecards_guard on public.timecards;
  create trigger timecards_guard
    before insert or update or delete on public.timecards
    for each row execute function public.guard_timecard();

  ---------------------------------------------------------------------------
  -- Row security: the canonical policies and nothing else.
  ---------------------------------------------------------------------------
  for r in
    select p.policyname from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'timecards'
      and p.policyname not in ('timecards_select', 'timecards_insert', 'timecards_update', 'timecards_delete')
  loop
    execute format('drop policy %I on public.timecards', r.policyname);
  end loop;

  alter table public.timecards enable row level security;
  drop policy if exists timecards_select on public.timecards;
  create policy timecards_select on public.timecards for select to authenticated
    using (company_id = public.user_company_id()
           and (public.user_rank() >= 2 or worker_user_id = auth.uid()));
  drop policy if exists timecards_insert on public.timecards;
  create policy timecards_insert on public.timecards for insert to authenticated
    with check (company_id = public.user_company_id() and public.user_rank() >= 1
                and public.company_can_write() and created_by = auth.uid());
  drop policy if exists timecards_update on public.timecards;
  create policy timecards_update on public.timecards for update to authenticated
    using (company_id = public.user_company_id() and public.company_can_write()
           and (public.user_rank() >= 2 or worker_user_id = auth.uid()))
    with check (company_id = public.user_company_id());
  drop policy if exists timecards_delete on public.timecards;
  create policy timecards_delete on public.timecards for delete to authenticated
    using (company_id = public.user_company_id() and public.company_can_write()
           and (public.user_rank() >= 2 or (created_by = auth.uid() and worker_user_id = auth.uid())));

  -- Pay is for project managers and up: nobody signed in reads these columns directly.
  revoke all on public.timecards from anon;
  revoke select on public.timecards from authenticated;
  grant insert, update, delete on public.timecards to authenticated;
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_columns
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'timecards'
    and c.column_name not in ('hourly_cost', 'labour_cost', 'total_cost');
  execute format('grant select (%s) on public.timecards to authenticated', v_columns);

  create index if not exists timecards_company_date_idx on public.timecards(company_id, work_date);
  create index if not exists timecards_worker_idx on public.timecards(worker_user_id) where worker_user_id is not null;

  ---------------------------------------------------------------------------
  -- Job costing labour on the legacy job_costing table.
  ---------------------------------------------------------------------------
  if to_regclass('public.job_costing') is null
     or to_regclass('public.projects') is null
     or not exists (
       select 1 from pg_attribute
       where attrelid = 'public.job_costing'::regclass and attname = 'budget_hours' and not attisdropped
     )
     or not exists (
       select 1
       from pg_index i
       join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
       where i.indrelid = 'public.job_costing'::regclass
         and i.indisunique and i.indnatts = 1 and i.indpred is null and a.attname = 'project_id'
     ) then
    raise notice 'Timecard job costing left alone: no legacy job_costing with one row per project.';
    return;
  end if;

  execute $create$
    create or replace function public.timecard_job_cost_refresh(p_project uuid)
    returns void
    language plpgsql
    security definer
    set search_path = ''
    as $body$
    declare
      v_company uuid;
      v_hours numeric;
      v_labour numeric;
    begin
      select p.company_id into v_company from public.projects p where p.id = p_project;
      if v_company is null then
        return;
      end if;
      select coalesce(sum(coalesce(t.regular_hours, 0) + coalesce(t.overtime_hours, 0)), 0),
             coalesce(sum(coalesce(t.labour_cost, 0)), 0)
        into v_hours, v_labour
      from public.timecards t
      where t.project_id = p_project
        and t.company_id = v_company
        and t.status in ('Approved', 'Exported');
      if v_hours <> 0 or v_labour <> 0 then
        insert into public.job_costing (company_id, project_id) values (v_company, p_project)
        on conflict (project_id) do nothing;
      end if;
      update public.job_costing j
      set actual_hours = v_hours, actual_labour = v_labour
      where j.project_id = p_project
        and (j.actual_hours is distinct from v_hours or j.actual_labour is distinct from v_labour);
    end
    $body$
  $create$;

  execute $create$
    create or replace function public.timecard_legacy_job_cost()
    returns trigger
    language plpgsql
    security definer
    set search_path = ''
    as $body$
    begin
      if tg_op <> 'INSERT' and old.project_id is not null then
        perform public.timecard_job_cost_refresh(old.project_id);
      end if;
      if tg_op <> 'DELETE' and new.project_id is not null
         and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id) then
        perform public.timecard_job_cost_refresh(new.project_id);
      end if;
      return null;
    end
    $body$
  $create$;

  revoke execute on function public.timecard_job_cost_refresh(uuid), public.timecard_legacy_job_cost()
  from public, anon, authenticated;

  drop trigger if exists timecards_legacy_job_cost on public.timecards;
  create trigger timecards_legacy_job_cost
    after insert or update or delete on public.timecards
    for each row execute function public.timecard_legacy_job_cost();

  -- Bring every job with approved hours up to date once. A job with no approved cards keeps
  -- whatever figures it already has until its first card is approved.
  perform public.timecard_job_cost_refresh(x.project_id)
  from (
    select distinct t.project_id from public.timecards t
    where t.project_id is not null and t.status in ('Approved', 'Exported')
  ) x;
end
$migration$;

notify pgrst, 'reload schema';

commit;
