-- audit_log is append-only: reject UPDATE, DELETE and TRUNCATE for every role, including the
-- app's. Retention purges, if ever needed, must be done by the table owner after disabling
-- these triggers on purpose.
CREATE FUNCTION "audit_log_reject_changes"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_log_no_update_delete"
BEFORE UPDATE OR DELETE ON "audit_log"
FOR EACH ROW EXECUTE FUNCTION "audit_log_reject_changes"();
--> statement-breakpoint
CREATE TRIGGER "audit_log_no_truncate"
BEFORE TRUNCATE ON "audit_log"
FOR EACH STATEMENT EXECUTE FUNCTION "audit_log_reject_changes"();
