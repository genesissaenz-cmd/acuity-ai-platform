BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE ROLE capability_probe NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT capability_probe TO CURRENT_USER;
CREATE SCHEMA capability_probe;
CREATE TABLE capability_probe.synthetic_rows(tenant text NOT NULL,value text NOT NULL);
ALTER TABLE capability_probe.synthetic_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE capability_probe.synthetic_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY synthetic_tenant ON capability_probe.synthetic_rows
  USING (tenant=current_setting('capability_probe.tenant',true));
INSERT INTO capability_probe.synthetic_rows VALUES ('synthetic-a','one'),('synthetic-b','two');
CREATE FUNCTION capability_probe.reject_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
  SET search_path=pg_catalog,capability_probe AS $$ BEGIN RAISE EXCEPTION 'synthetic update rejected'; END $$;
CREATE TRIGGER immutable_synthetic_row BEFORE UPDATE ON capability_probe.synthetic_rows
  FOR EACH ROW EXECUTE FUNCTION capability_probe.reject_update();
GRANT USAGE ON SCHEMA capability_probe TO capability_probe;
GRANT SELECT,UPDATE ON capability_probe.synthetic_rows TO capability_probe;
SET LOCAL ROLE capability_probe;
SET LOCAL capability_probe.tenant='synthetic-a';
DO $$ DECLARE visible integer; BEGIN
  SELECT count(*) INTO visible FROM capability_probe.synthetic_rows;
  IF visible<>1 THEN RAISE EXCEPTION 'synthetic RLS isolation failed'; END IF;
END $$;
DO $$ BEGIN
  UPDATE capability_probe.synthetic_rows SET value='changed' WHERE tenant='synthetic-a';
  RAISE EXCEPTION 'synthetic immutable trigger did not reject update';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'synthetic update rejected' THEN RAISE; END IF;
END $$;
RESET ROLE;
SELECT json_build_object('status','pass','syntheticRls','pass','forcedRls','pass','functionAndTrigger','pass') AS result;
ROLLBACK;
