-- Migration 061: Create build_jobs table for Ralphy build system
-- Tracks build execution queue and progress for MyVA platform

CREATE TABLE IF NOT EXISTS build_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  prd_content text NOT NULL, -- Snapshot of PRD at time of build
  status text NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'running', 'completed', 'failed', 'cancelled')
  ),
  current_story text, -- Current user story being processed (e.g., "US-042")
  total_stories smallint CHECK (total_stories > 0),
  completed_stories smallint NOT NULL DEFAULT 0 CHECK (completed_stories >= 0),
  github_repo_url text CHECK (
    github_repo_url IS NULL OR 
    github_repo_url ~* '^https://github\.com/[^/]+/[^/]+/?$'
  ),
  zip_download_url text, -- URL to download build artifact ZIP
  error_log text, -- Error messages if build fails
  queued_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  
  -- Constraints
  CONSTRAINT completed_stories_lte_total CHECK (
    total_stories IS NULL OR completed_stories <= total_stories
  ),
  CONSTRAINT timestamps_logical CHECK (
    (started_at IS NULL OR started_at >= queued_at) AND
    (completed_at IS NULL OR completed_at >= queued_at)
  )
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_build_jobs_user ON build_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_build_jobs_project ON build_jobs(project_id);
CREATE INDEX IF NOT EXISTS idx_build_jobs_status ON build_jobs(status, queued_at);
CREATE INDEX IF NOT EXISTS idx_build_jobs_user_status ON build_jobs(user_id, status);
CREATE INDEX IF NOT EXISTS idx_build_jobs_queued ON build_jobs(queued_at DESC) WHERE status = 'queued';

-- RLS Policies
ALTER TABLE build_jobs ENABLE ROW LEVEL SECURITY;

-- Users can view their own build jobs
CREATE POLICY build_jobs_select_own ON build_jobs
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own build jobs
CREATE POLICY build_jobs_insert_own ON build_jobs
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can update their own build jobs (e.g., to cancel)
CREATE POLICY build_jobs_update_own ON build_jobs
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Users can delete their own build jobs
CREATE POLICY build_jobs_delete_own ON build_jobs
  FOR DELETE
  USING (user_id = auth.uid());

-- Grant permissions
GRANT ALL ON build_jobs TO authenticated;

-- Comments
COMMENT ON TABLE build_jobs IS 'Ralphy build execution queue and progress tracking';
COMMENT ON COLUMN build_jobs.prd_content IS 'Snapshot of PRD content at time of build submission';
COMMENT ON COLUMN build_jobs.current_story IS 'Currently executing user story ID (e.g., US-042)';
COMMENT ON COLUMN build_jobs.total_stories IS 'Total number of user stories in PRD';
COMMENT ON COLUMN build_jobs.completed_stories IS 'Number of completed user stories';
COMMENT ON COLUMN build_jobs.zip_download_url IS 'URL to download completed build artifact';
COMMENT ON COLUMN build_jobs.error_log IS 'Error messages and stack traces if build fails';
