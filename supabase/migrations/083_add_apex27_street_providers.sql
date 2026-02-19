-- Migration 083: Add apex27 and street providers to user_connections
-- Required for per-user property workflow credential management.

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
    'openrouter',
    'rentcast',
    'apex27',
    'street'
  ));

COMMENT ON COLUMN user_connections.provider IS
  'Service provider: github, telegram, discord, google, hubspot, twitter, linkedin, instagram, youtube, openai, heygen, tavily, openrouter, rentcast, apex27, street';

