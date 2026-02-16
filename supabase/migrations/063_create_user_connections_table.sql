-- Migration 063: Create user_connections table
-- Stores OAuth connections (GitHub, Telegram, Discord) with Vault-secured tokens

CREATE TABLE IF NOT EXISTS user_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('github', 'telegram', 'discord')),
  provider_user_id text NOT NULL, -- GitHub user ID, Telegram user ID, Discord user ID
  access_token_vault_key text, -- Key reference to token stored in Supabase Vault
  metadata jsonb, -- Additional provider-specific data (username, avatar_url, etc.)
  connected_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  
  -- Unique constraint: one connection per user per provider
  CONSTRAINT unique_user_provider UNIQUE (user_id, provider)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_connections_user ON user_connections(user_id);
CREATE INDEX IF NOT EXISTS idx_user_connections_provider ON user_connections(user_id, provider);
CREATE INDEX IF NOT EXISTS idx_user_connections_active ON user_connections(user_id, provider) 
  WHERE revoked_at IS NULL;

-- RLS Policies
ALTER TABLE user_connections ENABLE ROW LEVEL SECURITY;

-- Users can view their own connections
CREATE POLICY user_connections_select_own ON user_connections
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own connections
CREATE POLICY user_connections_insert_own ON user_connections
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can update their own connections (e.g., refresh token, revoke)
CREATE POLICY user_connections_update_own ON user_connections
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Users can delete their own connections
CREATE POLICY user_connections_delete_own ON user_connections
  FOR DELETE
  USING (user_id = auth.uid());

-- Grant permissions
GRANT ALL ON user_connections TO authenticated;

-- Comments
COMMENT ON TABLE user_connections IS 'OAuth connections for GitHub, Telegram, Discord with Vault-secured tokens';
COMMENT ON COLUMN user_connections.provider IS 'OAuth provider: github, telegram, or discord';
COMMENT ON COLUMN user_connections.provider_user_id IS 'User ID from the provider (e.g., GitHub user ID)';
COMMENT ON COLUMN user_connections.access_token_vault_key IS 'Key reference to access token stored in Supabase Vault (NOT the actual token)';
COMMENT ON COLUMN user_connections.metadata IS 'Provider-specific metadata like username, avatar_url, scopes, etc.';
COMMENT ON COLUMN user_connections.revoked_at IS 'Timestamp when connection was revoked/disconnected by user';
