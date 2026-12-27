-- Golden Ink entries without an acceptance fee receipt (200 Level and above) remove any receipt
-- row left by an earlier, unfinished try (routes/golden-ink.ts), so the app must be able to
-- delete from golden_ink_files. 0017 created the table without this grant, which made every such
-- entry fail with a server error. Guarded so the PGlite tests, which have no mssn_app, still run.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
    GRANT DELETE ON public.golden_ink_files TO mssn_app;
  END IF;
END $$;
