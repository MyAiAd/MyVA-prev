-- Migration 080: Add service-role vault helper functions
-- The existing store_api_key/get_api_key functions check auth.uid() which fails for service-role calls.
-- These variants are for internal server-to-server use (n8n workflows calling MyVA internal API).

CREATE OR REPLACE FUNCTION get_api_key_service(
  p_user_id uuid,
  p_key_name text
)
RETURNS text
SECURITY DEFINER
SET search_path = public, vault, extensions
AS $$
DECLARE
  v_secret_name text;
  v_secret_value text;
BEGIN
  -- No auth.uid() check — this function is for service-role/internal use only.
  -- Caller (Next.js API route) must validate INTERNAL_SERVICE_TOKEN before calling this.
  v_secret_name := p_key_name || '_' || p_user_id::text;

  SELECT decrypted_secret INTO v_secret_value
  FROM vault.decrypted_secrets
  WHERE name = v_secret_name;

  RETURN v_secret_value;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION store_api_key_service(
  p_user_id uuid,
  p_key_name text,
  p_key_value text
)
RETURNS text
SECURITY DEFINER
SET search_path = public, vault, extensions
AS $$
DECLARE
  v_secret_name text;
  v_existing_id uuid;
BEGIN
  -- No auth.uid() check — for service-role/internal use only.
  v_secret_name := p_key_name || '_' || p_user_id::text;

  SELECT id INTO v_existing_id
  FROM vault.secrets
  WHERE name = v_secret_name
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    PERFORM vault.update_secret(v_existing_id, p_key_value, v_secret_name);
  ELSE
    PERFORM vault.create_secret(p_key_value, v_secret_name);
  END IF;

  RETURN v_secret_name;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION delete_api_key_service(
  p_user_id uuid,
  p_key_name text
)
RETURNS boolean
SECURITY DEFINER
SET search_path = public, vault, extensions
AS $$
DECLARE
  v_secret_name text;
  v_rows_deleted integer;
BEGIN
  v_secret_name := p_key_name || '_' || p_user_id::text;
  DELETE FROM vault.secrets WHERE name = v_secret_name;
  GET DIAGNOSTICS v_rows_deleted = ROW_COUNT;
  RETURN (v_rows_deleted > 0);
END;
$$ LANGUAGE plpgsql;

-- Only service_role should call these — not regular authenticated users
GRANT EXECUTE ON FUNCTION get_api_key_service(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION store_api_key_service(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION delete_api_key_service(uuid, text) TO service_role;

COMMENT ON FUNCTION get_api_key_service IS 'Service-role vault read — for internal API routes only (no auth.uid check)';
COMMENT ON FUNCTION store_api_key_service IS 'Service-role vault write — for internal API routes only (no auth.uid check)';
COMMENT ON FUNCTION delete_api_key_service IS 'Service-role vault delete — for internal API routes only (no auth.uid check)';
