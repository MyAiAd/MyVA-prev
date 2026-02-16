-- Migration 060: Create projects table for MyVA platform
-- Allows users to manage multiple app-building projects with PRDs

CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 200),
  description text CHECK (char_length(description) <= 1000),
  prd_content text, -- Markdown or plain text PRD
  github_repo_url text CHECK (
    github_repo_url IS NULL OR 
    github_repo_url ~* '^https://github\.com/[^/]+/[^/]+/?$'
  ),
  status text NOT NULL DEFAULT 'planning' CHECK (
    status IN ('planning', 'building', 'delivered', 'archived')
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(user_id, status);
CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(user_id, updated_at DESC);

-- Trigger to auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_projects_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS projects_updated_at_trigger ON projects;
CREATE TRIGGER projects_updated_at_trigger
  BEFORE UPDATE ON projects
  FOR EACH ROW
  EXECUTE FUNCTION update_projects_updated_at();

-- RLS Policies
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

-- Users can view their own projects
CREATE POLICY projects_select_own ON projects
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own projects
CREATE POLICY projects_insert_own ON projects
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can update their own projects
CREATE POLICY projects_update_own ON projects
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Users can delete their own projects
CREATE POLICY projects_delete_own ON projects
  FOR DELETE
  USING (user_id = auth.uid());

-- Grant permissions
GRANT ALL ON projects TO authenticated;

-- Comments
COMMENT ON TABLE projects IS 'MyVA app-building projects with PRD content and GitHub integration';
COMMENT ON COLUMN projects.prd_content IS 'Product Requirements Document content (Markdown or plain text)';
COMMENT ON COLUMN projects.github_repo_url IS 'GitHub repository URL for this project';
COMMENT ON COLUMN projects.status IS 'Project status: planning, building, delivered, or archived';
