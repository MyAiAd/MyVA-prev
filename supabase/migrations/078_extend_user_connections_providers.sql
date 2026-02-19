-- Migration 078: Extend user_connections to support n8n integration providers
-- Adds: google, hubspot, twitter, linkedin, instagram, youtube, openai, heygen, tavily
-- Keeps existing: github, telegram, discord

-- Drop the existing CHECK constraint and replace with expanded list
ALTER TABLE user_connections
  DROP CONSTRAINT IF EXISTS user_connections_provider_check;

ALTER TABLE user_connections
  ADD CONSTRAINT user_connections_provider_check
  CHECK (provider IN (
    'github',
    'telegram',
    'discord',
    'google',
    'hubspot',
    'twitter',
    'linkedin',
    'instagram',
    'youtube',
    'openai',
    'heygen',
    'tavily',
    'openrouter'
  ));

-- Update comment to reflect new providers
COMMENT ON TABLE user_connections IS 'OAuth connections and API key registrations for all integrated services';
COMMENT ON COLUMN user_connections.provider IS 'Service provider: github, telegram, discord, google, hubspot, twitter, linkedin, instagram, youtube, openai, heygen, tavily, openrouter';

-- Add a display_name column for showing connected account info (email, username, handle)
ALTER TABLE user_connections
  ADD COLUMN IF NOT EXISTS display_name text;

COMMENT ON COLUMN user_connections.display_name IS 'Human-readable identifier for the connected account (email, username, handle)';
