-- Migration 062: Create agent_sessions and agent_messages tables
-- Tracks PicoClaw AI agent conversations per user with multi-channel support

-- ============================================================================
-- Agent Sessions Table
-- Manages conversation sessions with PicoClaw agent across channels
-- ============================================================================

CREATE TABLE IF NOT EXISTS agent_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('web', 'telegram', 'discord')),
  session_data jsonb, -- Arbitrary session metadata (project context, preferences, etc.)
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_agent_sessions_user ON agent_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_channel ON agent_sessions(user_id, channel);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_active ON agent_sessions(user_id, last_active_at DESC);

-- Trigger to auto-update last_active_at when messages are added
CREATE OR REPLACE FUNCTION update_agent_session_activity()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE agent_sessions
  SET last_active_at = now()
  WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- RLS Policies
ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;

-- Users can view their own sessions
CREATE POLICY agent_sessions_select_own ON agent_sessions
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own sessions
CREATE POLICY agent_sessions_insert_own ON agent_sessions
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can update their own sessions
CREATE POLICY agent_sessions_update_own ON agent_sessions
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Users can delete their own sessions
CREATE POLICY agent_sessions_delete_own ON agent_sessions
  FOR DELETE
  USING (user_id = auth.uid());

-- Grant permissions
GRANT ALL ON agent_sessions TO authenticated;

-- Comments
COMMENT ON TABLE agent_sessions IS 'PicoClaw agent conversation sessions across web, Telegram, Discord';
COMMENT ON COLUMN agent_sessions.channel IS 'Communication channel: web, telegram, or discord';
COMMENT ON COLUMN agent_sessions.session_data IS 'Session metadata like project context, user preferences, etc.';
COMMENT ON COLUMN agent_sessions.last_active_at IS 'Timestamp of last message in this session';

-- ============================================================================
-- Agent Messages Table
-- Individual messages within agent sessions
-- ============================================================================

CREATE TABLE IF NOT EXISTS agent_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'agent', 'system')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_agent_messages_session ON agent_messages(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agent_messages_role ON agent_messages(session_id, role);

-- Trigger to update session activity when new message is added
CREATE TRIGGER agent_messages_update_session_activity
  AFTER INSERT ON agent_messages
  FOR EACH ROW
  EXECUTE FUNCTION update_agent_session_activity();

-- RLS Policies
ALTER TABLE agent_messages ENABLE ROW LEVEL SECURITY;

-- Users can view messages in their own sessions
CREATE POLICY agent_messages_select_own ON agent_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = agent_messages.session_id
        AND agent_sessions.user_id = auth.uid()
    )
  );

-- Users can create messages in their own sessions
CREATE POLICY agent_messages_insert_own ON agent_messages
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = session_id
        AND agent_sessions.user_id = auth.uid()
    )
  );

-- Users can update messages in their own sessions (e.g., editing)
CREATE POLICY agent_messages_update_own ON agent_messages
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = agent_messages.session_id
        AND agent_sessions.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = session_id
        AND agent_sessions.user_id = auth.uid()
    )
  );

-- Users can delete messages in their own sessions
CREATE POLICY agent_messages_delete_own ON agent_messages
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = agent_messages.session_id
        AND agent_sessions.user_id = auth.uid()
    )
  );

-- Grant permissions
GRANT ALL ON agent_messages TO authenticated;

-- Comments
COMMENT ON TABLE agent_messages IS 'Individual messages within PicoClaw agent conversations';
COMMENT ON COLUMN agent_messages.role IS 'Message sender: user, agent (PicoClaw), or system';
COMMENT ON COLUMN agent_messages.content IS 'Message text content';
