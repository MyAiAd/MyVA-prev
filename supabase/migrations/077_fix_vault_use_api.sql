-- Migration 077: Fix vault functions to use vault.create_secret / vault.update_secret
-- Direct INSERT into vault.secrets requires pgsodium privileges not available to SECURITY DEFINER.
-- Use the official Vault API wrapper functions instead.

DROP FUNCTION IF EXISTS store_api_key(uuid, text, text);
DROP FUNCTION IF EXISTS get_api_key(uuid, text);
DROP FUNCTION IF EXISTS delete_api_key(uuid, text);
DROP FUNCTION IF EXISTS has_api_key(uuid, text);

CREATE OR REPLACE FUNCTION store_api_key(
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
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot store keys for other users';
  END IF;

  v_secret_name := p_key_name || '_' || p_user_id::text;

  -- Check if a secret with this name already exists
  SELECT id INTO v_existing_id
  FROM vault.secrets
  WHERE name = v_secret_name
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    -- Update existing secret
    PERFORM vault.update_secret(v_existing_id, p_key_value, v_secret_name);
  ELSE
    -- Create new secret
    PERFORM vault.create_secret(p_key_value, v_secret_name);
  END IF;

  RETURN v_secret_name;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION get_api_key(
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
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot retrieve keys for other users';
  END IF;

  v_secret_name := p_key_name || '_' || p_user_id::text;

  SELECT decrypted_secret INTO v_secret_value
  FROM vault.decrypted_secrets
  WHERE name = v_secret_name;

  RETURN v_secret_value;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION delete_api_key(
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
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot delete keys for other users';
  END IF;

  v_secret_name := p_key_name || '_' || p_user_id::text;

  DELETE FROM vault.secrets WHERE name = v_secret_name;

  GET DIAGNOSTICS v_rows_deleted = ROW_COUNT;
  RETURN (v_rows_deleted > 0);
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION has_api_key(
  p_user_id uuid,
  p_key_name text
)
RETURNS boolean
SECURITY DEFINER
SET search_path = public, vault, extensions
AS $$
DECLARE
  v_secret_name text;
  v_exists boolean;
BEGIN
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot check keys for other users';
  END IF;

  v_secret_name := p_key_name || '_' || p_user_id::text;

  SELECT EXISTS (
    SELECT 1 FROM vault.secrets WHERE name = v_secret_name
  ) INTO v_exists;

  RETURN v_exists;
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION store_api_key(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION get_api_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION delete_api_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION has_api_key(uuid, text) TO authenticated;
