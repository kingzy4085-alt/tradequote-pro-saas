DO $$
BEGIN
  IF to_regclass('public.proposals') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'proposals' AND column_name = 'project_name'
    ) THEN
      ALTER TABLE public.proposals ALTER COLUMN project_name DROP NOT NULL;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'proposals' AND column_name = 'amount'
    ) THEN
      ALTER TABLE public.proposals ALTER COLUMN amount DROP NOT NULL;
    END IF;
  END IF;
END
$$;
