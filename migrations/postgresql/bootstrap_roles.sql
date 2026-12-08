-- Run once by the dedicated database administrator before migration 009.
-- This creates roles without passwords. Set login credentials through the host secret manager.
DO $$ BEGIN
  IF current_setting('server_version_num')::integer < 160000 THEN
    RAISE EXCEPTION 'Acuity role bootstrap requires PostgreSQL 16 or later';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolcreaterole OR rolsuper)) THEN
    RAISE EXCEPTION 'A dedicated database administrator with role provisioning rights is required';
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_db_owner') THEN
    CREATE ROLE acuity_db_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_ledger_writer') THEN
    CREATE ROLE acuity_ledger_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_runtime') THEN
    CREATE ROLE acuity_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_migrator') THEN
    CREATE ROLE acuity_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_reporting') THEN
    CREATE ROLE acuity_reporting LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_backup') THEN
    CREATE ROLE acuity_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT BYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='acuity_recovery') THEN
    CREATE ROLE acuity_recovery LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

-- Normalize even pre-existing roles. CREATE ROLE IF NOT EXISTS alone would preserve
-- unsafe attributes if a role had been provisioned manually before this bootstrap.
ALTER ROLE acuity_db_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
ALTER ROLE acuity_ledger_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
ALTER ROLE acuity_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
ALTER ROLE acuity_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
ALTER ROLE acuity_reporting LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
ALTER ROLE acuity_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT BYPASSRLS;
ALTER ROLE acuity_recovery LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;

GRANT acuity_db_owner TO acuity_migrator WITH INHERIT FALSE, SET TRUE;
GRANT acuity_db_owner TO acuity_recovery WITH INHERIT FALSE, SET TRUE;
GRANT acuity_ledger_writer TO acuity_db_owner WITH INHERIT FALSE, SET TRUE;
REVOKE acuity_db_owner FROM acuity_runtime, acuity_reporting, acuity_backup, acuity_ledger_writer;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_auth_members m
    JOIN pg_roles granted ON granted.oid=m.roleid
    JOIN pg_roles member ON member.oid=m.member
    WHERE (granted.rolname IN ('acuity_db_owner','acuity_ledger_writer')
      OR member.rolname IN ('acuity_db_owner','acuity_ledger_writer','acuity_runtime','acuity_migrator','acuity_reporting','acuity_backup','acuity_recovery'))
      AND NOT ((granted.rolname='acuity_db_owner' AND member.rolname IN ('acuity_migrator','acuity_recovery'))
        OR (granted.rolname='acuity_ledger_writer' AND member.rolname='acuity_db_owner'))
  ) THEN RAISE EXCEPTION 'Unexpected membership on an Acuity database role'; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS acuity_private AUTHORIZATION acuity_db_owner;
ALTER SCHEMA acuity_private OWNER TO acuity_db_owner;
GRANT USAGE, CREATE ON SCHEMA public TO acuity_db_owner WITH GRANT OPTION;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON SCHEMA acuity_private FROM PUBLIC;
GRANT USAGE ON SCHEMA acuity_private TO acuity_runtime, acuity_reporting, acuity_ledger_writer;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

-- Transfer only known Acuity objects in the dedicated application schema. The database
-- administrator must confirm this database is dedicated to Acuity before running the file.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT c.relname,c.relkind FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname IN (
      'acuity_schema_migrations','institutions','lifecycle_policies','institution_members','assistant_profiles',
      'marketing_workflows','executions','usage_rate_cards','usage_ledger','execution_cancellations','knowledge',
      'studio_skills','studio_references','conversations','studio_audit','evaluation_scenarios','evaluation_results',
      'request_quotas'
    ) AND c.relkind IN ('r','p')
  LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO acuity_db_owner',item.relname);
  END LOOP;
  FOR item IN SELECT p.oid::regprocedure AS signature FROM pg_proc p
    JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='reject_usage_ledger_mutation'
  LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO acuity_db_owner',item.signature);
  END LOOP;
END $$;
