-- Subscription cancel-at-period-end state on the company row.
-- WRITTEN, NOT APPLIED. Design and follow-up spec: docs/subscription-cancel-state.md.
-- Safe to run more than once. Apply in timestamp order after the queued
-- 20261220120000-20261220170000 migrations; nothing here depends on them, but the
-- queue order is the order the programme proofs, so do not jump it.
--
-- Why: Stripe's cancel_at_period_end is not stored today (gap documented in PR #138,
-- docs/stripe-webhook.md). A customer who cancels in the billing portal keeps full
-- access until current_period_end while subscription_status still reads 'active', and
-- the app cannot show "cancels on <date>" or warn before access ends.
--
-- The subscription columns live on public.companies (20261101000000_saas_core.sql):
-- stripe_customer_id, stripe_subscription_id, subscription_status (default
-- 'trialing'), trial_ends_at, current_period_end. The two new columns sit beside
-- them and follow the same rules:
--   * cancel_at_period_end mirrors Stripe's subscription.cancel_at_period_end.
--     The access-end date is the existing current_period_end; no second date
--     column is stored for it, so the two can never disagree.
--   * canceled_at mirrors Stripe's subscription.canceled_at (when the
--     cancellation was recorded in Stripe). It is audit/display state only:
--     access is decided by subscription_status / trial_ends_at exactly as today,
--     never by canceled_at. It is not a company-closure marker; closing a company
--     deletes the row (20261113000140_company_logo_and_closure.sql).
--
-- Backward compatible: current code selects named columns and ignores these, so
-- applying this before the webhook/UI follow-up changes no behaviour. Existing
-- rows read cancel_at_period_end = false, canceled_at = null. That is the truth
-- for everyone who has not cancelled; a company that already cancelled at period
-- end in Stripe before this column existed also reads false until the next
-- customer.subscription.updated event (or a manual Stripe reconciliation, which
-- needs Kyle's approval for any live Stripe read) corrects it. SQL cannot
-- backfill from Stripe, and this migration does not pretend to.
--
-- No policy or RLS change: companies_select (id = public.user_company_id()) and
-- companies_update already scope the whole row, new columns included. Columns on
-- companies are granted one by one (20261104000320_review_fixes.sql revoked the
-- table-wide select and re-granted named columns; tax_number and logo_path were
-- granted the same way), so the select grant below is required or the billing UI
-- follow-up could not read the columns at all. There is deliberately no update
-- grant: signed-in users must never forge cancellation state. The only writer is
-- the Stripe webhook follow-up running as service_role, whose table-level grant
-- already covers new columns.

alter table public.companies
  add column if not exists cancel_at_period_end boolean not null default false;
alter table public.companies
  add column if not exists canceled_at timestamptz;

comment on column public.companies.cancel_at_period_end is
  'Mirrors Stripe subscription.cancel_at_period_end. True while the subscription is set to cancel at current_period_end; access continues until then. Written only by the Stripe webhook.';
comment on column public.companies.canceled_at is
  'Mirrors Stripe subscription.canceled_at: when Stripe recorded the cancellation. Display/audit only; never decides access. Written only by the Stripe webhook.';

grant select (cancel_at_period_end, canceled_at) on public.companies to authenticated;

-- Fail loud, not silent: ADD COLUMN IF NOT EXISTS skips a pre-existing column of
-- the wrong shape, which would leave the follow-up code reading garbage. If the
-- columns are not exactly the shape above, stop the migration here.
do $$
declare
  v_bad text;
begin
  select string_agg(
           format('%s is %s, nullable=%s, default=%s',
                  c.column_name, c.data_type, c.is_nullable, coalesce(c.column_default, 'none')),
           '; ')
    into v_bad
    from information_schema.columns c
   where c.table_schema = 'public'
     and c.table_name = 'companies'
     and ((c.column_name = 'cancel_at_period_end'
           and not (c.data_type = 'boolean'
                    and c.is_nullable = 'NO'
                    and c.column_default ilike '%false%'))
       or (c.column_name = 'canceled_at'
           and not (c.data_type = 'timestamp with time zone'
                    and c.is_nullable = 'YES')));
  if v_bad is not null then
    raise exception 'subscription cancel state columns have the wrong shape: %', v_bad
      using errcode = '42804';
  end if;
  if (select count(*) from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = 'companies'
         and c.column_name in ('cancel_at_period_end', 'canceled_at')) <> 2 then
    raise exception 'subscription cancel state columns are missing on public.companies'
      using errcode = '42703';
  end if;
end $$;
