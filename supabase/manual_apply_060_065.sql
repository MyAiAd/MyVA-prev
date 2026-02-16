-- ============================================================================
-- IDEMPOTENT MANUAL APPLICATION OF MIGRATIONS 060-065
-- Apply these in Supabase SQL Editor
-- Safe to run multiple times - will not cause errors
-- ============================================================================

BEGIN;

-- ============================================================================
-- MIGRATION 060: Projects Table
-- ============================================================================

-- Drop existing policies
DROP POLICY IF EXISTS projects_select_own ON projects;
DROP POLICY IF EXISTS projects_insert_own ON projects;
DROP POLICY IF EXISTS projects_update_own ON projects;
DROP POLICY IF EXISTS projects_delete_own ON projects;

-- Drop existing trigger
DROP TRIGGER IF EXISTS projects_updated_at_trigger ON projects;

-- Create projects table
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  description text,
  prd_content text,
  status varchar(50) DEFAULT 'draft' CHECK (status IN ('draft', 'ready', 'building', 'completed', 'archived')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);

-- Function for auto-updating updated_at
CREATE OR REPLACE FUNCTION update_projects_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger
CREATE TRIGGER projects_updated_at_trigger
  BEFORE UPDATE ON projects
  FOR EACH ROW
  EXECUTE FUNCTION update_projects_updated_at();

-- Enable RLS
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY projects_select_own ON projects
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY projects_insert_own ON projects
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY projects_update_own ON projects
  FOR UPDATE
  USING (user_id = auth.uid());

CREATE POLICY projects_delete_own ON projects
  FOR DELETE
  USING (user_id = auth.uid());

COMMENT ON TABLE projects IS 'User projects for MyVA Platform - stores PRDs and build configurations';

-- ============================================================================
-- MIGRATION 061: Build Jobs Table
-- ============================================================================

-- Drop existing policies
DROP POLICY IF EXISTS build_jobs_select_own ON build_jobs;
DROP POLICY IF EXISTS build_jobs_insert_own ON build_jobs;
DROP POLICY IF EXISTS build_jobs_update_own ON build_jobs;

-- Create build_jobs table
CREATE TABLE IF NOT EXISTS build_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status varchar(50) DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
  current_story varchar(255),
  total_stories int,
  completed_stories int DEFAULT 0,
  github_repo_url text,
  zip_download_url text,
  error_log text,
  queued_at timestamptz DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_build_jobs_project ON build_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_build_jobs_user ON build_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_build_jobs_status ON build_jobs(status);
CREATE INDEX IF NOT EXISTS idx_build_jobs_queued ON build_jobs(queued_at DESC);

-- Enable RLS
ALTER TABLE build_jobs ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY build_jobs_select_own ON build_jobs
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY build_jobs_insert_own ON build_jobs
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY build_jobs_update_own ON build_jobs
  FOR UPDATE
  USING (user_id = auth.uid());

COMMENT ON TABLE build_jobs IS 'Tracks Ralphy build jobs and their progress';

-- ============================================================================
-- MIGRATION 062: Agent Sessions and Messages Tables
-- ============================================================================

-- Drop existing policies
DROP POLICY IF EXISTS agent_sessions_select_own ON agent_sessions;
DROP POLICY IF EXISTS agent_sessions_insert_own ON agent_sessions;
DROP POLICY IF EXISTS agent_sessions_update_own ON agent_sessions;
DROP POLICY IF EXISTS agent_sessions_delete_own ON agent_sessions;
DROP POLICY IF EXISTS agent_messages_select_own ON agent_messages;
DROP POLICY IF EXISTS agent_messages_insert_own ON agent_messages;
DROP POLICY IF EXISTS agent_messages_update_own ON agent_messages;
DROP POLICY IF EXISTS agent_messages_delete_own ON agent_messages;

-- Drop existing trigger
DROP TRIGGER IF EXISTS agent_messages_update_session_activity ON agent_messages;

-- Create agent_sessions table
CREATE TABLE IF NOT EXISTS agent_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('web', 'telegram', 'discord')),
  session_data jsonb,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Create agent_messages table
CREATE TABLE IF NOT EXISTS agent_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'agent', 'system')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Function to update session activity
CREATE OR REPLACE FUNCTION update_agent_session_activity()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE agent_sessions
  SET last_active_at = now()
  WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update session activity
CREATE TRIGGER agent_messages_update_session_activity
  AFTER INSERT ON agent_messages
  FOR EACH ROW
  EXECUTE FUNCTION update_agent_session_activity();

-- Indexes
CREATE INDEX IF NOT EXISTS idx_agent_sessions_user ON agent_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_channel ON agent_sessions(user_id, channel);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_active ON agent_sessions(user_id, last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_messages_session ON agent_messages(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agent_messages_role ON agent_messages(session_id, role);

-- Enable RLS
ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_messages ENABLE ROW LEVEL SECURITY;

-- RLS Policies for agent_sessions
CREATE POLICY agent_sessions_select_own ON agent_sessions
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY agent_sessions_insert_own ON agent_sessions
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY agent_sessions_update_own ON agent_sessions
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY agent_sessions_delete_own ON agent_sessions
  FOR DELETE
  USING (user_id = auth.uid());

-- RLS Policies for agent_messages
CREATE POLICY agent_messages_select_own ON agent_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = agent_messages.session_id
      AND agent_sessions.user_id = auth.uid()
    )
  );

CREATE POLICY agent_messages_insert_own ON agent_messages
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM agent_sessions
      WHERE agent_sessions.id = session_id
      AND agent_sessions.user_id = auth.uid()
    )
  );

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
GRANT ALL ON agent_sessions TO authenticated;
GRANT ALL ON agent_messages TO authenticated;

COMMENT ON TABLE agent_sessions IS 'PicoClaw agent conversation sessions across web, Telegram, Discord';
COMMENT ON COLUMN agent_sessions.channel IS 'Communication channel: web, telegram, or discord';
COMMENT ON COLUMN agent_sessions.session_data IS 'Session metadata like project context, user preferences, etc.';
COMMENT ON COLUMN agent_sessions.last_active_at IS 'Timestamp of last message in this session';
COMMENT ON TABLE agent_messages IS 'Individual messages within PicoClaw agent conversations';
COMMENT ON COLUMN agent_messages.role IS 'Message sender: user, agent (PicoClaw), or system';
COMMENT ON COLUMN agent_messages.content IS 'Message text content';

-- ============================================================================
-- MIGRATION 063: User Connections Table
-- ============================================================================

-- Drop existing policies
DROP POLICY IF EXISTS user_connections_select_own ON user_connections;
DROP POLICY IF EXISTS user_connections_insert_own ON user_connections;
DROP POLICY IF EXISTS user_connections_update_own ON user_connections;
DROP POLICY IF EXISTS user_connections_delete_own ON user_connections;

-- Create user_connections table
CREATE TABLE IF NOT EXISTS user_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider varchar(50) NOT NULL CHECK (provider IN ('github', 'telegram', 'discord')),
  provider_user_id varchar(255) NOT NULL,
  access_token_vault_key text,
  metadata jsonb DEFAULT '{}',
  connected_at timestamptz DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE(user_id, provider)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_user_connections_user ON user_connections(user_id);
CREATE INDEX IF NOT EXISTS idx_user_connections_provider ON user_connections(provider);
CREATE INDEX IF NOT EXISTS idx_user_connections_active ON user_connections(user_id, provider) 
  WHERE revoked_at IS NULL;

-- Enable RLS
ALTER TABLE user_connections ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY user_connections_select_own ON user_connections
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY user_connections_insert_own ON user_connections
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY user_connections_update_own ON user_connections
  FOR UPDATE
  USING (user_id = auth.uid());

CREATE POLICY user_connections_delete_own ON user_connections
  FOR DELETE
  USING (user_id = auth.uid());

COMMENT ON TABLE user_connections IS 'External service connections (GitHub, Telegram, Discord)';

-- ============================================================================
-- MIGRATION 064: Life Wheel Tables
-- ============================================================================

-- Drop existing policies
DROP POLICY IF EXISTS life_wheels_select_own ON life_wheels;
DROP POLICY IF EXISTS life_wheels_insert_own ON life_wheels;
DROP POLICY IF EXISTS life_wheels_update_own ON life_wheels;
DROP POLICY IF EXISTS life_wheels_delete_own ON life_wheels;
DROP POLICY IF EXISTS life_wheel_categories_select_own ON life_wheel_categories;
DROP POLICY IF EXISTS life_wheel_categories_insert_own ON life_wheel_categories;
DROP POLICY IF EXISTS life_wheel_categories_update_own ON life_wheel_categories;
DROP POLICY IF EXISTS life_wheel_categories_delete_own ON life_wheel_categories;
DROP POLICY IF EXISTS action_plans_select_own ON action_plans;
DROP POLICY IF EXISTS action_plans_insert_own ON action_plans;
DROP POLICY IF EXISTS action_plans_update_own ON action_plans;
DROP POLICY IF EXISTS action_plans_delete_own ON action_plans;

-- Create life_wheels table
CREATE TABLE IF NOT EXISTS life_wheels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title varchar(255),
  description text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Create life_wheel_categories table
CREATE TABLE IF NOT EXISTS life_wheel_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wheel_id uuid NOT NULL REFERENCES life_wheels(id) ON DELETE CASCADE,
  name varchar(255) NOT NULL,
  description text,
  rating int NOT NULL CHECK (rating >= 0 AND rating <= 10),
  notes text,
  sort_order int DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Create action_plans table
CREATE TABLE IF NOT EXISTS action_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES life_wheel_categories(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title varchar(255) NOT NULL,
  description text,
  deadline timestamptz,
  completed boolean DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_life_wheels_user ON life_wheels(user_id);
CREATE INDEX IF NOT EXISTS idx_life_wheels_created ON life_wheels(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_life_wheel_categories_wheel ON life_wheel_categories(wheel_id);
CREATE INDEX IF NOT EXISTS idx_life_wheel_categories_sort ON life_wheel_categories(wheel_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_action_plans_category ON action_plans(category_id);
CREATE INDEX IF NOT EXISTS idx_action_plans_user ON action_plans(user_id);
CREATE INDEX IF NOT EXISTS idx_action_plans_deadline ON action_plans(deadline) WHERE completed = false;
CREATE INDEX IF NOT EXISTS idx_action_plans_completed ON action_plans(completed);

-- Enable RLS
ALTER TABLE life_wheels ENABLE ROW LEVEL SECURITY;
ALTER TABLE life_wheel_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE action_plans ENABLE ROW LEVEL SECURITY;

-- RLS Policies for life_wheels
CREATE POLICY life_wheels_select_own ON life_wheels
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY life_wheels_insert_own ON life_wheels
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY life_wheels_update_own ON life_wheels
  FOR UPDATE
  USING (user_id = auth.uid());

CREATE POLICY life_wheels_delete_own ON life_wheels
  FOR DELETE
  USING (user_id = auth.uid());

-- RLS Policies for life_wheel_categories
CREATE POLICY life_wheel_categories_select_own ON life_wheel_categories
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM life_wheels
      WHERE life_wheels.id = life_wheel_categories.wheel_id
      AND life_wheels.user_id = auth.uid()
    )
  );

CREATE POLICY life_wheel_categories_insert_own ON life_wheel_categories
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM life_wheels
      WHERE life_wheels.id = life_wheel_categories.wheel_id
      AND life_wheels.user_id = auth.uid()
    )
  );

CREATE POLICY life_wheel_categories_update_own ON life_wheel_categories
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM life_wheels
      WHERE life_wheels.id = life_wheel_categories.wheel_id
      AND life_wheels.user_id = auth.uid()
    )
  );

CREATE POLICY life_wheel_categories_delete_own ON life_wheel_categories
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM life_wheels
      WHERE life_wheels.id = life_wheel_categories.wheel_id
      AND life_wheels.user_id = auth.uid()
    )
  );

-- RLS Policies for action_plans
CREATE POLICY action_plans_select_own ON action_plans
  FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY action_plans_insert_own ON action_plans
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

CREATE POLICY action_plans_update_own ON action_plans
  FOR UPDATE
  USING (user_id = auth.uid());

CREATE POLICY action_plans_delete_own ON action_plans
  FOR DELETE
  USING (user_id = auth.uid());

COMMENT ON TABLE life_wheels IS 'Life Wheel assessments for users';
COMMENT ON TABLE life_wheel_categories IS 'Categories within a Life Wheel with ratings';
COMMENT ON TABLE action_plans IS 'Action plans for improving Life Wheel categories';

-- ============================================================================
-- MIGRATION 065: Life Wheel RLS Policies (Additional)
-- ============================================================================

-- This migration adds any additional RLS policies or refinements
-- Most policies are already created in migration 064 above

-- Grant permissions
GRANT ALL ON life_wheels TO authenticated;
GRANT ALL ON life_wheel_categories TO authenticated;
GRANT ALL ON action_plans TO authenticated;

-- ============================================================================
-- FINAL VERIFICATION
-- ============================================================================

-- Verify critical tables exist
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    RAISE EXCEPTION 'projects table not created';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'user_connections') THEN
    RAISE EXCEPTION 'user_connections table not created';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'life_wheels') THEN
    RAISE EXCEPTION 'life_wheels table not created';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'life_wheel_categories') THEN
    RAISE EXCEPTION 'life_wheel_categories table not created';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'action_plans') THEN
    RAISE EXCEPTION 'action_plans table not created';
  END IF;
  
  RAISE NOTICE '✅ All required tables exist!';
  RAISE NOTICE '✅ Migrations 060-065 applied successfully!';
END $$;

COMMIT;

-- ============================================================================
-- COMPLETED: Migrations 060-065 Applied
-- Safe to run multiple times - all operations are idempotent
-- ============================================================================
