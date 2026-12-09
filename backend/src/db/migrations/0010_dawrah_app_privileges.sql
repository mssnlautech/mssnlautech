DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mssn_app') THEN
		GRANT SELECT, INSERT, UPDATE ON
			public.dawrah_days,
			public.dawrah_attendees,
			public.dawrah_attendance,
			public.dawrah_certificates
		TO mssn_app;
	END IF;
END
$$;
