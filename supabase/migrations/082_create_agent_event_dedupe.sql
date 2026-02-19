-- Migration 082: Durable dedupe for proactive n8n -> agent events
-- N8N-US-033: replace in-memory dedupe with persistent idempotency keys

CREATE TABLE IF NOT EXISTS agent_event_dedupe (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('gmail_push', 'calendar_push', 'agent_event')),
  dedupe_key text NOT NULL,
  event_type text,
  payload_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  UNIQUE(user_id, source, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_agent_event_dedupe_expires_at ON agent_event_dedupe(expires_at);
CREATE INDEX IF NOT EXISTS idx_agent_event_dedupe_user_source ON agent_event_dedupe(user_id, source);

ALTER TABLE agent_event_dedupe ENABLE ROW LEVEL SECURITY;

CREATE POLICY agent_event_dedupe_select_own ON agent_event_dedupe
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY agent_event_dedupe_insert_service ON agent_event_dedupe
  FOR INSERT
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION register_agent_event_dedupe(
  p_user_id uuid,
  p_source text,
  p_dedupe_key text,
  p_event_type text DEFAULT NULL,
  p_payload_hash text DEFAULT NULL,
  p_ttl_seconds integer DEFAULT 1209600
)
RETURNS boolean
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer := 0;
BEGIN
  -- Opportunistic cleanup to prevent unbounded growth.
  DELETE FROM agent_event_dedupe
  WHERE expires_at < now();

  INSERT INTO agent_event_dedupe (
    user_id,
    source,
    dedupe_key,
    event_type,
    payload_hash,
    expires_at
  )
  VALUES (
    p_user_id,
    p_source,
    p_dedupe_key,
    p_event_type,
    p_payload_hash,
    now() + make_interval(secs => GREATEST(p_ttl_seconds, 60))
  )
  ON CONFLICT (user_id, source, dedupe_key) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted = 1;
END;
$$ LANGUAGE plpgsql;

GRANT SELECT ON agent_event_dedupe TO authenticated;
GRANT EXECUTE ON FUNCTION register_agent_event_dedupe(uuid, text, text, text, text, integer) TO service_role;

COMMENT ON TABLE agent_event_dedupe IS 'Durable idempotency keys for proactive n8n/agent events.';
