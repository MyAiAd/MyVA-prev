-- ============================================================================
-- IDEMPOTENT MYVA DATABASE SETUP
-- Run this in Supabase SQL Editor
-- Safe to run multiple times - includes all migrations 060-069
-- ============================================================================

BEGIN;

-- ============================================================================
-- PROJECTS TABLE (Migration 060)
-- ============================================================================

DROP POLICY IF EXISTS projects_select_own ON projects;
DROP POLICY IF EXISTS projects_insert_own ON projects;
DROP POLICY IF EXISTS projects_update_own ON projects;
DROP POLICY IF EXISTS projects_delete_own ON projects;
DROP TRIGGER IF EXISTS projects_updated_at_trigger ON projects;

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

CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);

CREATE OR REPLACE FUNCTION update_projects_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER projects_updated_at_trigger
  BEFORE UPDATE ON projects
  FOR EACH ROW
  EXECUTE FUNCTION update_projects_updated_at();

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY projects_select_own ON projects FOR SELECT USING (user_id = auth.uid());
CREATE POLICY projects_insert_own ON projects FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY projects_update_own ON projects FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY projects_delete_own ON projects FOR DELETE USING (user_id = auth.uid());

-- ============================================================================
-- BUILD JOBS TABLE (Migration 061)
-- ============================================================================

DROP POLICY IF EXISTS build_jobs_select_own ON build_jobs;
DROP POLICY IF EXISTS build_jobs_insert_own ON build_jobs;
DROP POLICY IF EXISTS build_jobs_update_own ON build_jobs;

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

CREATE INDEX IF NOT EXISTS idx_build_jobs_project ON build_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_build_jobs_user ON build_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_build_jobs_status ON build_jobs(status);
CREATE INDEX IF NOT EXISTS idx_build_jobs_queued ON build_jobs(queued_at DESC);

ALTER TABLE build_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY build_jobs_select_own ON build_jobs FOR SELECT USING (user_id = auth.uid());
CREATE POLICY build_jobs_insert_own ON build_jobs FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY build_jobs_update_own ON build_jobs FOR UPDATE USING (user_id = auth.uid());

-- ============================================================================
-- AGENT TABLES (Migration 062)
-- ============================================================================

DROP POLICY IF EXISTS agent_sessions_select_own ON agent_sessions;
DROP POLICY IF EXISTS agent_sessions_insert_own ON agent_sessions;
DROP POLICY IF EXISTS agent_sessions_update_own ON agent_sessions;
DROP POLICY IF EXISTS agent_sessions_delete_own ON agent_sessions;
DROP POLICY IF EXISTS agent_messages_select_own ON agent_messages;
DROP POLICY IF EXISTS agent_messages_insert_own ON agent_messages;
DROP POLICY IF EXISTS agent_messages_update_own ON agent_messages;
DROP POLICY IF EXISTS agent_messages_delete_own ON agent_messages;
DROP TRIGGER IF EXISTS agent_messages_update_session_activity ON agent_messages;

CREATE TABLE IF NOT EXISTS agent_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('web', 'telegram', 'discord')),
  session_data jsonb,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agent_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'agent', 'system')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION update_agent_session_activity()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE agent_sessions SET last_active_at = now() WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER agent_messages_update_session_activity
  AFTER INSERT ON agent_messages
  FOR EACH ROW
  EXECUTE FUNCTION update_agent_session_activity();

CREATE INDEX IF NOT EXISTS idx_agent_sessions_user ON agent_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_channel ON agent_sessions(user_id, channel);
CREATE INDEX IF NOT EXISTS idx_agent_sessions_active ON agent_sessions(user_id, last_active_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_messages_session ON agent_messages(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_agent_messages_role ON agent_messages(session_id, role);

ALTER TABLE agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY agent_sessions_select_own ON agent_sessions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY agent_sessions_insert_own ON agent_sessions FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY agent_sessions_update_own ON agent_sessions FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY agent_sessions_delete_own ON agent_sessions FOR DELETE USING (user_id = auth.uid());

CREATE POLICY agent_messages_select_own ON agent_messages FOR SELECT 
  USING (EXISTS (SELECT 1 FROM agent_sessions WHERE agent_sessions.id = agent_messages.session_id AND agent_sessions.user_id = auth.uid()));
CREATE POLICY agent_messages_insert_own ON agent_messages FOR INSERT 
  WITH CHECK (EXISTS (SELECT 1 FROM agent_sessions WHERE agent_sessions.id = session_id AND agent_sessions.user_id = auth.uid()));
CREATE POLICY agent_messages_update_own ON agent_messages FOR UPDATE 
  USING (EXISTS (SELECT 1 FROM agent_sessions WHERE agent_sessions.id = agent_messages.session_id AND agent_sessions.user_id = auth.uid()));
CREATE POLICY agent_messages_delete_own ON agent_messages FOR DELETE 
  USING (EXISTS (SELECT 1 FROM agent_sessions WHERE agent_sessions.id = agent_messages.session_id AND agent_sessions.user_id = auth.uid()));

-- ============================================================================
-- USER CONNECTIONS TABLE (Migration 063)
-- ============================================================================

DROP POLICY IF EXISTS user_connections_select_own ON user_connections;
DROP POLICY IF EXISTS user_connections_insert_own ON user_connections;
DROP POLICY IF EXISTS user_connections_update_own ON user_connections;
DROP POLICY IF EXISTS user_connections_delete_own ON user_connections;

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

CREATE INDEX IF NOT EXISTS idx_user_connections_user ON user_connections(user_id);
CREATE INDEX IF NOT EXISTS idx_user_connections_provider ON user_connections(provider);
CREATE INDEX IF NOT EXISTS idx_user_connections_active ON user_connections(user_id, provider) WHERE revoked_at IS NULL;

ALTER TABLE user_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_connections_select_own ON user_connections FOR SELECT USING (user_id = auth.uid());
CREATE POLICY user_connections_insert_own ON user_connections FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY user_connections_update_own ON user_connections FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY user_connections_delete_own ON user_connections FOR DELETE USING (user_id = auth.uid());

-- ============================================================================
-- LIFE WHEEL TABLES (Migration 064)
-- ============================================================================

DROP POLICY IF EXISTS wheels_select_own ON wheels;
DROP POLICY IF EXISTS wheels_insert_own ON wheels;
DROP POLICY IF EXISTS wheels_update_own ON wheels;
DROP POLICY IF EXISTS wheels_delete_own ON wheels;
DROP POLICY IF EXISTS categories_select_own ON categories;
DROP POLICY IF EXISTS categories_insert_own ON categories;
DROP POLICY IF EXISTS categories_update_own ON categories;
DROP POLICY IF EXISTS categories_delete_own ON categories;
DROP POLICY IF EXISTS ratings_select_own ON ratings;
DROP POLICY IF EXISTS ratings_insert_own ON ratings;
DROP POLICY IF EXISTS ratings_update_own ON ratings;
DROP POLICY IF EXISTS ratings_delete_own ON ratings;
DROP POLICY IF EXISTS action_plans_select_own ON action_plans;
DROP POLICY IF EXISTS action_plans_insert_own ON action_plans;
DROP POLICY IF EXISTS action_plans_update_own ON action_plans;
DROP POLICY IF EXISTS action_plans_delete_own ON action_plans;
DROP TRIGGER IF EXISTS wheels_updated_at_trigger ON wheels;

CREATE TABLE IF NOT EXISTS wheels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) >= 1 AND char_length(title) <= 200),
  description text CHECK (char_length(description) <= 1000),
  template_id uuid REFERENCES templates(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wheel_id uuid NOT NULL REFERENCES wheels(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 100),
  description text CHECK (char_length(description) <= 500),
  color text,
  order_index smallint NOT NULL CHECK (order_index >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating >= 1 AND rating <= 10),
  note text CHECK (char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS action_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  goal text NOT NULL CHECK (char_length(goal) >= 1 AND char_length(goal) <= 500),
  current_rating smallint NOT NULL CHECK (current_rating >= 1 AND current_rating <= 10),
  target_rating smallint NOT NULL CHECK (target_rating >= 1 AND target_rating <= 10),
  deadline date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'cancelled', 'missed')),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT target_gt_current CHECK (target_rating > current_rating)
);

CREATE OR REPLACE FUNCTION update_wheels_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER wheels_updated_at_trigger
  BEFORE UPDATE ON wheels
  FOR EACH ROW
  EXECUTE FUNCTION update_wheels_updated_at();

CREATE INDEX IF NOT EXISTS idx_wheels_user ON wheels(user_id);
CREATE INDEX IF NOT EXISTS idx_wheels_project ON wheels(project_id);
CREATE INDEX IF NOT EXISTS idx_wheels_updated ON wheels(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_categories_wheel ON categories(wheel_id, order_index);
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_wheel_name ON categories(wheel_id, LOWER(name));
CREATE INDEX IF NOT EXISTS idx_ratings_category ON ratings(category_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_action_plans_category ON action_plans(category_id);
CREATE INDEX IF NOT EXISTS idx_action_plans_status ON action_plans(status, deadline);
CREATE INDEX IF NOT EXISTS idx_action_plans_deadline ON action_plans(deadline) WHERE status = 'active';

ALTER TABLE wheels ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE action_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY wheels_select_own ON wheels FOR SELECT USING (user_id = auth.uid());
CREATE POLICY wheels_insert_own ON wheels FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY wheels_update_own ON wheels FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY wheels_delete_own ON wheels FOR DELETE USING (user_id = auth.uid());

CREATE POLICY categories_select_own ON categories FOR SELECT 
  USING (EXISTS (SELECT 1 FROM wheels WHERE wheels.id = categories.wheel_id AND wheels.user_id = auth.uid()));
CREATE POLICY categories_insert_own ON categories FOR INSERT 
  WITH CHECK (EXISTS (SELECT 1 FROM wheels WHERE wheels.id = categories.wheel_id AND wheels.user_id = auth.uid()));
CREATE POLICY categories_update_own ON categories FOR UPDATE 
  USING (EXISTS (SELECT 1 FROM wheels WHERE wheels.id = categories.wheel_id AND wheels.user_id = auth.uid()));
CREATE POLICY categories_delete_own ON categories FOR DELETE 
  USING (EXISTS (SELECT 1 FROM wheels WHERE wheels.id = categories.wheel_id AND wheels.user_id = auth.uid()));

CREATE POLICY ratings_select_own ON ratings FOR SELECT 
  USING (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = ratings.category_id AND wheels.user_id = auth.uid()));
CREATE POLICY ratings_insert_own ON ratings FOR INSERT 
  WITH CHECK (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = ratings.category_id AND wheels.user_id = auth.uid()));
CREATE POLICY ratings_update_own ON ratings FOR UPDATE 
  USING (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = ratings.category_id AND wheels.user_id = auth.uid()));
CREATE POLICY ratings_delete_own ON ratings FOR DELETE 
  USING (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = ratings.category_id AND wheels.user_id = auth.uid()));

CREATE POLICY action_plans_select_own ON action_plans FOR SELECT 
  USING (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = action_plans.category_id AND wheels.user_id = auth.uid()));
CREATE POLICY action_plans_insert_own ON action_plans FOR INSERT 
  WITH CHECK (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = action_plans.category_id AND wheels.user_id = auth.uid()));
CREATE POLICY action_plans_update_own ON action_plans FOR UPDATE 
  USING (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = action_plans.category_id AND wheels.user_id = auth.uid()));
CREATE POLICY action_plans_delete_own ON action_plans FOR DELETE 
  USING (EXISTS (SELECT 1 FROM categories JOIN wheels ON wheels.id = categories.wheel_id WHERE categories.id = action_plans.category_id AND wheels.user_id = auth.uid()));

GRANT ALL ON wheels TO authenticated;
GRANT ALL ON categories TO authenticated;
GRANT ALL ON ratings TO authenticated;
GRANT ALL ON action_plans TO authenticated;

-- ============================================================================
-- USER CONNECTIONS (Migration 063) 
-- ============================================================================

DROP POLICY IF EXISTS user_connections_select_own ON user_connections;
DROP POLICY IF EXISTS user_connections_insert_own ON user_connections;
DROP POLICY IF EXISTS user_connections_update_own ON user_connections;
DROP POLICY IF EXISTS user_connections_delete_own ON user_connections;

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

CREATE INDEX IF NOT EXISTS idx_user_connections_user ON user_connections(user_id);
CREATE INDEX IF NOT EXISTS idx_user_connections_provider ON user_connections(provider);
CREATE INDEX IF NOT EXISTS idx_user_connections_active ON user_connections(user_id, provider) WHERE revoked_at IS NULL;

ALTER TABLE user_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_connections_select_own ON user_connections FOR SELECT USING (user_id = auth.uid());
CREATE POLICY user_connections_insert_own ON user_connections FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY user_connections_update_own ON user_connections FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY user_connections_delete_own ON user_connections FOR DELETE USING (user_id = auth.uid());

-- ============================================================================
-- VAULT HELPERS (Migration 066)
-- ============================================================================

DROP FUNCTION IF EXISTS store_api_key(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS get_api_key(UUID, TEXT);
DROP FUNCTION IF EXISTS delete_api_key(UUID, TEXT);

CREATE OR REPLACE FUNCTION store_api_key(user_id UUID, key_name TEXT, key_value TEXT)
RETURNS TEXT AS $$
DECLARE vault_key TEXT;
BEGIN
  vault_key := user_id::text || '_' || key_name;
  INSERT INTO vault.secrets (id, name, secret)
  VALUES (gen_random_uuid(), vault_key, key_value)
  ON CONFLICT (name) DO UPDATE SET secret = EXCLUDED.secret, updated_at = now();
  RETURN vault_key;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION get_api_key(user_id UUID, key_name TEXT)
RETURNS TEXT AS $$
DECLARE vault_key TEXT; key_value TEXT;
BEGIN
  vault_key := user_id::text || '_' || key_name;
  SELECT decrypted_secret INTO key_value FROM vault.decrypted_secrets WHERE name = vault_key;
  RETURN key_value;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION delete_api_key(user_id UUID, key_name TEXT)
RETURNS BOOLEAN AS $$
DECLARE vault_key TEXT;
BEGIN
  vault_key := user_id::text || '_' || key_name;
  DELETE FROM vault.secrets WHERE name = vault_key;
  RETURN true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION store_api_key(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION get_api_key(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION delete_api_key(UUID, TEXT) TO authenticated;

-- ============================================================================
-- PARENT WHEEL TRACKING (Migration 067)
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'wheels' AND column_name = 'parent_wheel_id') THEN
    ALTER TABLE wheels ADD COLUMN parent_wheel_id uuid REFERENCES wheels(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS idx_wheels_parent ON wheels(parent_wheel_id);
  END IF;
END $$;

-- ============================================================================
-- PUSH SUBSCRIPTIONS (Migration 068)
-- ============================================================================

-- Drop existing policies first
DO $$
BEGIN
  DROP POLICY IF EXISTS push_subscriptions_select ON push_subscriptions;
  DROP POLICY IF EXISTS push_subscriptions_insert ON push_subscriptions;
  DROP POLICY IF EXISTS push_subscriptions_update ON push_subscriptions;
  DROP POLICY IF EXISTS push_subscriptions_delete ON push_subscriptions;
EXCEPTION
  WHEN undefined_table THEN NULL;
END $$;

-- Drop existing trigger
DO $$
BEGIN
  DROP TRIGGER IF EXISTS push_subscriptions_updated_at ON push_subscriptions;
EXCEPTION
  WHEN undefined_table THEN NULL;
END $$;

-- Create table
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription jsonb NOT NULL,
  active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Add active column if it doesn't exist (for tables created before this migration)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'push_subscriptions' AND column_name = 'active'
  ) THEN
    ALTER TABLE push_subscriptions ADD COLUMN active boolean DEFAULT true;
  END IF;
END $$;

-- Create function
CREATE OR REPLACE FUNCTION update_push_subscriptions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger
CREATE TRIGGER push_subscriptions_updated_at
  BEFORE UPDATE ON push_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION update_push_subscriptions_updated_at();

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_active ON push_subscriptions(user_id, active);

-- Enable RLS
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY push_subscriptions_select ON push_subscriptions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY push_subscriptions_insert ON push_subscriptions FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY push_subscriptions_update ON push_subscriptions FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY push_subscriptions_delete ON push_subscriptions FOR DELETE USING (auth.uid() = user_id);

-- ============================================================================
-- STORAGE BUCKET (Migration 069)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('build-artifacts', 'build-artifacts', false, 104857600, ARRAY['application/zip', 'application/x-zip-compressed'])
ON CONFLICT (id) DO UPDATE SET file_size_limit = 104857600, allowed_mime_types = ARRAY['application/zip', 'application/x-zip-compressed'];

DROP POLICY IF EXISTS "Users can read own build artifacts" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own build artifacts" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own build artifacts" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own build artifacts" ON storage.objects;

CREATE POLICY "Users can read own build artifacts" ON storage.objects FOR SELECT
  USING (bucket_id = 'build-artifacts' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Users can upload own build artifacts" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'build-artifacts' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Users can update own build artifacts" ON storage.objects FOR UPDATE
  USING (bucket_id = 'build-artifacts' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Users can delete own build artifacts" ON storage.objects FOR DELETE
  USING (bucket_id = 'build-artifacts' AND (storage.foldername(name))[1] = auth.uid()::text);

-- ============================================================================
-- VERIFICATION
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'projects') THEN
    RAISE EXCEPTION 'projects table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'build_jobs') THEN
    RAISE EXCEPTION 'build_jobs table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'user_connections') THEN
    RAISE EXCEPTION 'user_connections table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'wheels') THEN
    RAISE EXCEPTION 'wheels table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'categories') THEN
    RAISE EXCEPTION 'categories table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'ratings') THEN
    RAISE EXCEPTION 'ratings table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'action_plans') THEN
    RAISE EXCEPTION 'action_plans table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'push_subscriptions') THEN
    RAISE EXCEPTION 'push_subscriptions table missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'build-artifacts') THEN
    RAISE EXCEPTION 'build-artifacts bucket missing';
  END IF;
  
  RAISE NOTICE '============================================';
  RAISE NOTICE '✅ ALL MYVA CORE TABLES CREATED!';
  RAISE NOTICE '============================================';
  RAISE NOTICE '✅ projects';
  RAISE NOTICE '✅ build_jobs';
  RAISE NOTICE '✅ agent_sessions & agent_messages';
  RAISE NOTICE '✅ user_connections (GitHub/Telegram/Discord)';
  RAISE NOTICE '✅ wheels, categories, ratings';
  RAISE NOTICE '✅ action_plans';
  RAISE NOTICE '✅ push_subscriptions';
  RAISE NOTICE '✅ build-artifacts storage bucket';
  RAISE NOTICE '✅ vault helper functions';
  RAISE NOTICE '============================================';
  RAISE NOTICE 'Ready to test US-046, US-048, US-082, US-094!';
END $$;

COMMIT;
