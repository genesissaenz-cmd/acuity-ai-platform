-- Requires bootstrap_roles.sql to have been run by the dedicated database administrator.
-- Tenant context is a transaction-local, signed capability. A freely set custom GUC
-- without its HMAC is ignored by every RLS policy.
CREATE TABLE IF NOT EXISTS acuity_private.tenant_context_secret (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  secret bytea NOT NULL CHECK (octet_length(secret) >= 32)
);
REVOKE ALL ON acuity_private.tenant_context_secret FROM PUBLIC, acuity_runtime, acuity_reporting, acuity_ledger_writer, acuity_backup;

CREATE OR REPLACE FUNCTION acuity_private.tenant_allowed(candidate text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, acuity_private, public AS $$
DECLARE
  payload text := current_setting('acuity.tenant_context', true);
  nonce text := current_setting('acuity.tenant_nonce', true);
  signature text := current_setting('acuity.tenant_signature', true);
  issued_at text;
  key_bytes bytea;
BEGIN
  IF payload IS NULL OR nonce IS NULL OR signature IS NULL THEN RETURN false; END IF;
  issued_at := split_part(nonce,':',1);
  IF nonce !~ '^[0-9]{13}:[0-9a-f-]{36}$' OR issued_at::bigint > (extract(epoch FROM clock_timestamp())*1000)::bigint + 5000
      OR (extract(epoch FROM clock_timestamp())*1000)::bigint - issued_at::bigint > 60000 THEN RETURN false; END IF;
  SELECT secret INTO key_bytes FROM acuity_private.tenant_context_secret WHERE singleton;
  IF key_bytes IS NULL OR encode(public.hmac(convert_to(octet_length(payload)::text || ':' || payload || nonce,'UTF8'),key_bytes,'sha256'),'hex') <> signature THEN
    RETURN false;
  END IF;
  IF jsonb_typeof(payload::jsonb) <> 'array' THEN RETURN false; END IF;
  RETURN EXISTS (SELECT 1 FROM jsonb_array_elements_text(payload::jsonb) AS item(value) WHERE item.value=candidate);
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$$;
ALTER FUNCTION acuity_private.tenant_allowed(text) OWNER TO acuity_db_owner;
REVOKE ALL ON FUNCTION acuity_private.tenant_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION acuity_private.tenant_allowed(text) TO acuity_runtime, acuity_reporting, acuity_ledger_writer;

CREATE OR REPLACE FUNCTION acuity_private.set_tenant_context(payload text, nonce text, signature text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, acuity_private, public AS $$
DECLARE key_bytes bytea;
DECLARE issued_at bigint;
BEGIN
  IF payload IS NULL OR length(payload)>8192 OR nonce IS NULL OR length(nonce)<16 OR length(nonce)>128
      OR nonce !~ '^[0-9]{13}:[0-9a-f-]{36}$' OR signature !~ '^[a-f0-9]{64}$' OR jsonb_typeof(payload::jsonb)<>'array'
      OR jsonb_array_length(payload::jsonb)<1 OR jsonb_array_length(payload::jsonb)>200 THEN
    RAISE EXCEPTION 'invalid tenant context' USING ERRCODE='42501';
  END IF;
  issued_at := split_part(nonce,':',1)::bigint;
  IF issued_at > (extract(epoch FROM clock_timestamp())*1000)::bigint + 5000
      OR (extract(epoch FROM clock_timestamp())*1000)::bigint - issued_at > 60000 THEN
    RAISE EXCEPTION 'expired tenant context' USING ERRCODE='42501';
  END IF;
  SELECT secret INTO key_bytes FROM acuity_private.tenant_context_secret WHERE singleton;
  IF key_bytes IS NULL OR encode(public.hmac(convert_to(octet_length(payload)::text || ':' || payload || nonce,'UTF8'),key_bytes,'sha256'),'hex') <> signature THEN
    RAISE EXCEPTION 'invalid tenant context signature' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(payload::jsonb) AS item(value) WHERE item.value='' OR length(item.value)>256) THEN
    RAISE EXCEPTION 'invalid tenant context values' USING ERRCODE='42501';
  END IF;
  PERFORM set_config('acuity.tenant_context',payload,true);
  PERFORM set_config('acuity.tenant_nonce',nonce,true);
  PERFORM set_config('acuity.tenant_signature',signature,true);
END;
$$;
ALTER FUNCTION acuity_private.set_tenant_context(text,text,text) OWNER TO acuity_db_owner;
REVOKE ALL ON FUNCTION acuity_private.set_tenant_context(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION acuity_private.set_tenant_context(text,text,text) TO acuity_runtime, acuity_reporting;

DO $$
DECLARE table_name text;
DECLARE tenant_column text;
DECLARE tenant_tables text[] := ARRAY[
  'institutions','lifecycle_policies','institution_members','assistant_profiles','marketing_workflows',
  'executions','execution_cancellations','knowledge','studio_skills','studio_references','conversations',
  'studio_audit','evaluation_scenarios','evaluation_results','request_quotas','usage_ledger'
];
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO acuity_runtime, acuity_reporting, acuity_backup, acuity_ledger_writer',current_schema());
  -- Fail migration rather than silently leaving a newly added tenant table unprotected.
  FOREACH table_name IN ARRAY tenant_tables LOOP
    IF to_regclass(format('%I.%I',current_schema(),table_name)) IS NULL THEN
      RAISE EXCEPTION 'required tenant table %.% is missing',current_schema(),table_name;
    END IF;
    tenant_column := CASE WHEN table_name='institutions' THEN 'id' ELSE 'tenant' END;
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY',current_schema(),table_name);
    EXECUTE format('ALTER TABLE %I.%I FORCE ROW LEVEL SECURITY',current_schema(),table_name);
    EXECUTE format('CREATE POLICY acuity_tenant_scope ON %I.%I USING (acuity_private.tenant_allowed(%I)) WITH CHECK (acuity_private.tenant_allowed(%I))',current_schema(),table_name,tenant_column,tenant_column);
    EXECUTE format('CREATE POLICY acuity_owner_maintenance ON %I.%I TO acuity_db_owner USING (true) WITH CHECK (true)',current_schema(),table_name);
    EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC',current_schema(),table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I.%I TO acuity_runtime',current_schema(),table_name);
    EXECUTE format('GRANT SELECT ON %I.%I TO acuity_reporting, acuity_backup',current_schema(),table_name);
  END LOOP;

  -- Rate cards are deliberately shared immutable reference data. Runtime can read them;
  -- only the ledger-writer function can add a hash-validated card.
  EXECUTE format('REVOKE ALL ON %I.usage_rate_cards FROM PUBLIC, acuity_runtime, acuity_reporting',current_schema());
  EXECUTE format('GRANT SELECT ON %I.usage_rate_cards TO acuity_runtime, acuity_reporting, acuity_backup',current_schema());
  EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON %I.usage_ledger FROM PUBLIC, acuity_runtime, acuity_reporting',current_schema());
  EXECUTE format('REVOKE INSERT ON %I.usage_ledger FROM acuity_runtime, acuity_reporting',current_schema());
  EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON %I.usage_rate_cards FROM acuity_runtime, acuity_reporting',current_schema());
  EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO acuity_runtime',current_schema());
  EXECUTE format('GRANT SELECT ON ALL SEQUENCES IN SCHEMA %I TO acuity_reporting, acuity_backup',current_schema());
  EXECUTE format('REVOKE ALL ON %I.acuity_schema_migrations FROM PUBLIC, acuity_runtime, acuity_reporting, acuity_backup',current_schema());

  -- These tenant roots remain as tombstones so retained usage evidence keeps its owner.
  ALTER TABLE executions ADD CONSTRAINT executions_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE knowledge ADD CONSTRAINT knowledge_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE studio_skills ADD CONSTRAINT studio_skills_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE studio_references ADD CONSTRAINT studio_references_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE conversations ADD CONSTRAINT conversations_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE studio_audit ADD CONSTRAINT studio_audit_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE evaluation_scenarios ADD CONSTRAINT evaluation_scenarios_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE request_quotas ADD CONSTRAINT request_quotas_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE usage_ledger ADD CONSTRAINT usage_ledger_tenant_institution_fk
    FOREIGN KEY (tenant) REFERENCES institutions(id) NOT VALID;
  ALTER TABLE executions VALIDATE CONSTRAINT executions_tenant_institution_fk;
  ALTER TABLE knowledge VALIDATE CONSTRAINT knowledge_tenant_institution_fk;
  ALTER TABLE studio_skills VALIDATE CONSTRAINT studio_skills_tenant_institution_fk;
  ALTER TABLE studio_references VALIDATE CONSTRAINT studio_references_tenant_institution_fk;
  ALTER TABLE conversations VALIDATE CONSTRAINT conversations_tenant_institution_fk;
  ALTER TABLE studio_audit VALIDATE CONSTRAINT studio_audit_tenant_institution_fk;
  ALTER TABLE evaluation_scenarios VALIDATE CONSTRAINT evaluation_scenarios_tenant_institution_fk;
  ALTER TABLE request_quotas VALIDATE CONSTRAINT request_quotas_tenant_institution_fk;
  ALTER TABLE usage_ledger VALIDATE CONSTRAINT usage_ledger_tenant_institution_fk;
END $$;

DO $$
DECLARE app_schema text:=current_schema();
BEGIN
  EXECUTE format($function$
    CREATE OR REPLACE FUNCTION acuity_private.execution_exists(p_tenant text,p_execution text)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path=pg_catalog,acuity_private,%I AS $body$
      SELECT acuity_private.tenant_allowed(p_tenant) AND EXISTS (
        SELECT 1 FROM %I.executions e WHERE e.tenant=p_tenant AND e.id=p_execution
      )
    $body$
  $function$,app_schema,app_schema);
END $$;
ALTER FUNCTION acuity_private.execution_exists(text,text) OWNER TO acuity_db_owner;
REVOKE ALL ON FUNCTION acuity_private.execution_exists(text,text) FROM PUBLIC,acuity_runtime,acuity_reporting;
GRANT EXECUTE ON FUNCTION acuity_private.execution_exists(text,text) TO acuity_ledger_writer;

-- One narrowly scoped definer function is the only runtime write path into protected
-- accounting tables. It checks signed tenant scope and the canonical shared rate-card hash.
DO $$
DECLARE app_schema text := current_schema();
BEGIN
  EXECUTE format($function$
    CREATE FUNCTION %I.acuity_append_usage_event(
      tenant text, subject_hash text, execution text, event_key text, kind text, amount_micros bigint,
      currency text, model text, rate_card_id text, input_tokens integer, output_tokens integer,
      cached_tokens integer, rate_date date, occurred_at timestamptz, reason text,
      input_rate_micros_per_mtok bigint, output_rate_micros_per_mtok bigint
    ) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
      SET search_path = pg_catalog, %I, acuity_private AS $body$
    DECLARE card_payload text;
    DECLARE inserted integer;
    BEGIN
      IF NOT acuity_private.tenant_allowed(tenant) THEN
        RAISE EXCEPTION 'tenant context required for ledger write' USING ERRCODE='42501';
      END IF;
      IF subject_hash !~ '^[a-f0-9]+$' OR length(subject_hash)<>64
          OR execution !~ '^[A-Za-z0-9][A-Za-z0-9._:-]*$' OR length(execution)>128
          OR event_key !~ '^[A-Za-z0-9][A-Za-z0-9._:/,-]*$' OR length(event_key)>512
          OR kind NOT IN ('reservation','usage','release','correction','provider-reported')
          OR amount_micros < -1000000000000 OR amount_micros > 1000000000000
          OR (kind IN ('reservation','usage','provider-reported') AND amount_micros < 0)
          OR (kind='release' AND amount_micros > 0)
          OR currency <> 'USD' OR model IS NULL OR length(model)<1 OR length(model)>100
          OR rate_card_id IS NULL OR length(rate_card_id)<1 OR length(rate_card_id)>160
          OR input_tokens < 0 OR input_tokens > 10000000 OR output_tokens < 0 OR output_tokens > 10000000
          OR cached_tokens < 0 OR cached_tokens > input_tokens
          OR reason IS NOT NULL AND (length(reason)>160 OR reason ~ '[[:cntrl:]]')
          THEN
        RAISE EXCEPTION 'invalid usage ledger event' USING ERRCODE='22023';
      END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('acuity:tenant:' || tenant,0));
      IF NOT acuity_private.execution_exists(acuity_append_usage_event.tenant,acuity_append_usage_event.execution) THEN
        RAISE EXCEPTION 'execution not found for usage event' USING ERRCODE='22023';
      END IF;
      -- Serialize all events for one execution before checking its reservation balance.
      PERFORM pg_advisory_xact_lock(hashtextextended('acuity:usage:' || tenant || ':' || execution,0));
      IF kind='release' AND -amount_micros > COALESCE((
        SELECT SUM(l.amount_micros) FROM usage_ledger l WHERE l.tenant=acuity_append_usage_event.tenant
          AND l.execution=acuity_append_usage_event.execution AND l.event_key<>acuity_append_usage_event.event_key
          AND l.kind IN ('reservation','release')
      ),0) THEN
        RAISE EXCEPTION 'usage release exceeds outstanding reservation' USING ERRCODE='22023';
      END IF;
      IF input_rate_micros_per_mtok IS NOT NULL OR output_rate_micros_per_mtok IS NOT NULL THEN
        IF input_rate_micros_per_mtok IS NULL OR output_rate_micros_per_mtok IS NULL OR kind<>'usage'
            OR input_rate_micros_per_mtok<0 OR output_rate_micros_per_mtok<0
            OR input_rate_micros_per_mtok>1000000000000 OR output_rate_micros_per_mtok>1000000000000 THEN
          RAISE EXCEPTION 'invalid rate card payload' USING ERRCODE='22023';
        END IF;
        card_payload := '{"provider":"openai","model":' || to_json(model)::text
          || ',"inputRateMicrosPerMTok":' || input_rate_micros_per_mtok::text
          || ',"outputRateMicrosPerMTok":' || output_rate_micros_per_mtok::text
          || ',"rateDate":' || to_json(rate_date::text)::text || '}';
        IF rate_card_id <> 'sha256:' || encode(public.digest(convert_to(card_payload,'UTF8'),'sha256'),'hex') THEN
          RAISE EXCEPTION 'rate card hash mismatch' USING ERRCODE='22023';
        END IF;
        INSERT INTO usage_rate_cards(id,provider,model,effective_date,input_rate_micros_per_mtok,output_rate_micros_per_mtok,created_at)
          VALUES(rate_card_id,'openai',model,rate_date,input_rate_micros_per_mtok,output_rate_micros_per_mtok,occurred_at)
          ON CONFLICT(id) DO NOTHING;
      END IF;
      INSERT INTO usage_ledger(tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,
        input_tokens,output_tokens,cached_tokens,rate_date,occurred_at,reason)
        VALUES(tenant,subject_hash,execution,event_key,kind,amount_micros,currency,model,rate_card_id,
          input_tokens,output_tokens,cached_tokens,rate_date,occurred_at,reason)
        ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS inserted = ROW_COUNT;
      RETURN inserted=1;
    END;
    $body$;
  $function$,app_schema,app_schema);
  EXECUTE format('GRANT CREATE ON SCHEMA %I TO acuity_ledger_writer',app_schema);
  EXECUTE format('ALTER FUNCTION %I.acuity_append_usage_event(text,text,text,text,text,bigint,text,text,text,integer,integer,integer,date,timestamptz,text,bigint,bigint) OWNER TO acuity_ledger_writer',app_schema);
  EXECUTE format('REVOKE CREATE ON SCHEMA %I FROM acuity_ledger_writer',app_schema);
  EXECUTE format('REVOKE ALL ON FUNCTION %I.acuity_append_usage_event(text,text,text,text,text,bigint,text,text,text,integer,integer,integer,date,timestamptz,text,bigint,bigint) FROM PUBLIC',app_schema);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %I.acuity_append_usage_event(text,text,text,text,text,bigint,text,text,text,integer,integer,integer,date,timestamptz,text,bigint,bigint) TO acuity_runtime',app_schema);
  EXECUTE format('GRANT SELECT, INSERT ON %I.usage_ledger TO acuity_ledger_writer',app_schema);
  EXECUTE format('GRANT INSERT ON %I.usage_rate_cards TO acuity_ledger_writer',app_schema);
  EXECUTE format('GRANT SELECT ON %I.usage_rate_cards TO acuity_ledger_writer',app_schema);
  EXECUTE format('CREATE POLICY acuity_ledger_writer_insert ON %I.usage_ledger FOR INSERT TO acuity_ledger_writer WITH CHECK (acuity_private.tenant_allowed(tenant))',app_schema);
  EXECUTE format('CREATE POLICY acuity_ledger_writer_rate_card ON %I.usage_ledger FOR SELECT TO acuity_ledger_writer USING (acuity_private.tenant_allowed(tenant))',app_schema);
END $$;

-- Recovery discovers only active tenant IDs via this narrow definer function, then runs
-- normal row-scoped recovery under a signed tenant context. It cannot read tenant payloads.
DO $$
DECLARE app_schema text := current_schema();
BEGIN
  EXECUTE format($function$
    CREATE FUNCTION %I.acuity_active_tenants() RETURNS SETOF text
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,%I,acuity_private
      AS $body$ SELECT id FROM institutions WHERE COALESCE(value->>'offboarded','false') <> 'true' ORDER BY id $body$;
  $function$,app_schema,app_schema);
  EXECUTE format('ALTER FUNCTION %I.acuity_active_tenants() OWNER TO acuity_db_owner',app_schema);
  EXECUTE format('REVOKE ALL ON FUNCTION %I.acuity_active_tenants() FROM PUBLIC',app_schema);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %I.acuity_active_tenants() TO acuity_runtime',app_schema);
END $$;
