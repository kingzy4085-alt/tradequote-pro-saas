-- Remove only the permissive legacy policy that grants all authenticated
-- users access to estimates. The established estimates_select/insert/update/
-- delete policies remain in place and continue to enforce tenant ownership,
-- module rank, and subscription write access.
drop policy if exists estimates_all_auth on public.estimates;
