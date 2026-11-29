-- Revoke execute on trigger helper from anon/authenticated/public.
-- set_updated_at_timestamp is only meant to run as a BEFORE UPDATE trigger.
REVOKE ALL ON FUNCTION public.set_updated_at_timestamp() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_updated_at_timestamp() FROM anon;
REVOKE ALL ON FUNCTION public.set_updated_at_timestamp() FROM authenticated;
