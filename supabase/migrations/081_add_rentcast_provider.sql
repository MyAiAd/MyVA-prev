-- Migration 081: Add rentcast to user_connections provider check
-- Extends the provider constraint to include RentCast (US rental market data API)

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
    'rentcast'
  ));

COMMENT ON COLUMN user_connections.provider IS 'Service provider: github, telegram, discord, google, hubspot, twitter, linkedin, instagram, youtube, openai, heygen, tavily, openrouter, rentcast';
