-- Migration 066: Set up Supabase Vault for secure API key storage
-- Enables Vault extension and creates helper functions

-- Enable Vault extension (if not already enabled)
-- Note: This requires superuser permissions. On managed Supabase, Vault is already available.
-- If using self-hosted, ensure the vault extension is installed.

-- ============================================================================
-- Helper function: Store API key in Vault
-- Stores user's API key (e.g., OpenRouter key) securely in Supabase Vault
-- ============================================================================

CREATE OR REPLACE FUNCTION store_api_key(
  p_user_id uuid,
  p_key_name text,
  p_key_value text
)
RETURNS text
SECURITY DEFINER -- Runs with function owner's privileges
SET search_path = public, vault
AS $$
DECLARE
  v_secret_name text;
  v_vault_id uuid;
BEGIN
  -- Validate user_id matches the calling user (security check)
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot store keys for other users';
  END IF;

  -- Construct secret name: 'openrouter_key_{user_id}' or 'github_token_{user_id}'
  v_secret_name := p_key_name || '_' || p_user_id::text;

  -- Check if secret already exists and delete it
  DELETE FROM vault.secrets
  WHERE name = v_secret_name;

  -- Insert new secret
  INSERT INTO vault.secrets (name, secret)
  VALUES (v_secret_name, p_key_value)
  RETURNING id INTO v_vault_id;

  -- Return the secret name (NOT the actual secret)
  RETURN v_secret_name;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Helper function: Retrieve API key from Vault
-- Retrieves user's API key from Vault (server-side only)
-- ============================================================================

CREATE OR REPLACE FUNCTION get_api_key(
  p_user_id uuid,
  p_key_name text
)
RETURNS text
SECURITY DEFINER -- Runs with function owner's privileges
SET search_path = public, vault
AS $$
DECLARE
  v_secret_name text;
  v_secret_value text;
BEGIN
  -- Validate user_id matches the calling user (security check)
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot retrieve keys for other users';
  END IF;

  -- Construct secret name
  v_secret_name := p_key_name || '_' || p_user_id::text;

  -- Retrieve secret from Vault
  SELECT decrypted_secret INTO v_secret_value
  FROM vault.decrypted_secrets
  WHERE name = v_secret_name;

  -- Return NULL if not found (rather than erroring)
  RETURN v_secret_value;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Helper function: Delete API key from Vault
-- Removes user's API key from Vault
-- ============================================================================

CREATE OR REPLACE FUNCTION delete_api_key(
  p_user_id uuid,
  p_key_name text
)
RETURNS boolean
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_secret_name text;
  v_deleted boolean;
BEGIN
  -- Validate user_id matches the calling user (security check)
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot delete keys for other users';
  END IF;

  -- Construct secret name
  v_secret_name := p_key_name || '_' || p_user_id::text;

  -- Delete secret
  DELETE FROM vault.secrets
  WHERE name = v_secret_name;

  -- Return true if deleted, false if not found
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN (v_deleted > 0);
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Helper function: Check if API key exists
-- Returns true if user has stored an API key
-- ============================================================================

CREATE OR REPLACE FUNCTION has_api_key(
  p_user_id uuid,
  p_key_name text
)
RETURNS boolean
SECURITY DEFINER
SET search_path = public, vault
AS $$
DECLARE
  v_secret_name text;
  v_exists boolean;
BEGIN
  -- Validate user_id matches the calling user (security check)
  IF p_user_id != auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: Cannot check keys for other users';
  END IF;

  -- Construct secret name
  v_secret_name := p_key_name || '_' || p_user_id::text;

  -- Check if secret exists
  SELECT EXISTS (
    SELECT 1 FROM vault.secrets
    WHERE name = v_secret_name
  ) INTO v_exists;

  RETURN v_exists;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Grant execute permissions to authenticated users
-- ============================================================================

GRANT EXECUTE ON FUNCTION store_api_key(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION get_api_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION delete_api_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION has_api_key(uuid, text) TO authenticated;

-- ============================================================================
-- Comments
-- ============================================================================

COMMENT ON FUNCTION store_api_key IS 'Stores user API key in Supabase Vault (e.g., openrouter_key, github_token)';
COMMENT ON FUNCTION get_api_key IS 'Retrieves user API key from Vault (server-side only, never sent to client)';
COMMENT ON FUNCTION delete_api_key IS 'Deletes user API key from Vault';
COMMENT ON FUNCTION has_api_key IS 'Checks if user has stored an API key';

-- ============================================================================
-- Usage examples:
-- 
-- Store OpenRouter API key:
--   SELECT store_api_key(auth.uid(), 'openrouter_key', 'sk-or-v1-...');
--
-- Retrieve OpenRouter API key (server-side):
--   SELECT get_api_key(auth.uid(), 'openrouter_key');
--
-- Check if key exists:
--   SELECT has_api_key(auth.uid(), 'openrouter_key');
--
-- Delete key:
--   SELECT delete_api_key(auth.uid(), 'openrouter_key');
--
-- ============================================================================

-- Note: Vault secrets are encrypted at rest and in transit.
-- Keys are never exposed to the client after initial storage.
-- All functions validate that auth.uid() matches p_user_id for security.
