-- Migration 079: Create n8n_usage_log table for per-tenant workflow tracking
-- US-028: Usage tracking and rate limiting

CREATE TABLE IF NOT EXISTS n8n_usage_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workflow_name text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  duration_ms integer,
  status text NOT NULL CHECK (status IN ('success', 'error', 'rate_limited')),
  error_message text,
  metadata jsonb
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_n8n_usage_log_user ON n8n_usage_log(user_id);
CREATE INDEX IF NOT EXISTS idx_n8n_usage_log_workflow ON n8n_usage_log(user_id, workflow_name);
CREATE INDEX IF NOT EXISTS idx_n8n_usage_log_started ON n8n_usage_log(user_id, started_at DESC);

-- RLS
ALTER TABLE n8n_usage_log ENABLE ROW LEVEL SECURITY;

-- Users can view their own logs
CREATE POLICY n8n_usage_log_select_own ON n8n_usage_log
  FOR SELECT
  USING (user_id = auth.uid());

-- Service role can insert logs (n8n calls via internal API)
-- Users cannot insert directly
CREATE POLICY n8n_usage_log_insert_service ON n8n_usage_log
  FOR INSERT
  WITH CHECK (true); -- controlled by service role key in application layer

-- Grant SELECT to authenticated users (for user's own logs via RLS)
GRANT SELECT ON n8n_usage_log TO authenticated;

-- ─────────────────────────────────────────────
-- Rate limit default configuration table
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS n8n_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_category text NOT NULL UNIQUE,
  max_per_day integer NOT NULL,
  description text
);

-- Default rate limits per workflow category
INSERT INTO n8n_rate_limits (workflow_category, max_per_day, description)
VALUES
  ('email', 100, 'Email operations: send, read, search, reply, draft, label'),
  ('calendar', 50, 'Calendar operations: create, view, update, delete events'),
  ('contacts', 100, 'CRM operations: contacts, companies, deals, lists'),
  ('image_create', 20, 'AI image generation'),
  ('image_edit', 20, 'AI image editing'),
  ('video_heygen', 5, 'HeyGen avatar video creation'),
  ('video_faceless', 3, 'Faceless video pipeline'),
  ('social_post', 50, 'Social media posting: YouTube, X, LinkedIn, Instagram'),
  ('content_create', 20, 'Content creation: blog posts, articles'),
  ('doc_create', 50, 'Google Docs creation'),
  ('blog_pipeline', 10, 'Full blog pipeline: research → write → image → save'),
  ('linkedin_pipeline', 10, 'LinkedIn post pipeline'),
  ('web_search', 100, 'Web research and search operations')
ON CONFLICT (workflow_category) DO NOTHING;

GRANT SELECT ON n8n_rate_limits TO authenticated;

-- ─────────────────────────────────────────────
-- Helper function: log n8n execution
-- Called by MyVA internal API after workflow completion
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION log_n8n_execution(
  p_user_id uuid,
  p_workflow_name text,
  p_status text,
  p_duration_ms integer DEFAULT NULL,
  p_error_message text DEFAULT NULL,
  p_metadata jsonb DEFAULT NULL
)
RETURNS uuid
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_log_id uuid;
BEGIN
  INSERT INTO n8n_usage_log (
    user_id, workflow_name, status, duration_ms, error_message, metadata, completed_at
  ) VALUES (
    p_user_id,
    p_workflow_name,
    p_status,
    p_duration_ms,
    p_error_message,
    p_metadata,
    now()
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$ LANGUAGE plpgsql;

-- ─────────────────────────────────────────────
-- Helper function: check rate limit
-- Returns whether user can make another workflow call today
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION check_n8n_rate_limit(
  p_user_id uuid,
  p_workflow_category text
)
RETURNS jsonb
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_max_per_day integer;
  v_used_today integer;
  v_reset_at timestamptz;
  v_allowed boolean;
BEGIN
  -- Get limit for this category
  SELECT max_per_day INTO v_max_per_day
  FROM n8n_rate_limits
  WHERE workflow_category = p_workflow_category;

  IF v_max_per_day IS NULL THEN
    -- Unknown category: use default limit of 50/day
    v_max_per_day := 50;
  END IF;

  -- Count uses today (UTC day)
  SELECT COUNT(*) INTO v_used_today
  FROM n8n_usage_log
  WHERE user_id = p_user_id
    AND workflow_name LIKE '%' || p_workflow_category || '%'
    AND started_at >= date_trunc('day', now() AT TIME ZONE 'UTC')
    AND status != 'rate_limited';

  v_allowed := v_used_today < v_max_per_day;
  v_reset_at := date_trunc('day', now() AT TIME ZONE 'UTC') + interval '1 day';

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'used', v_used_today,
    'limit', v_max_per_day,
    'remaining', GREATEST(0, v_max_per_day - v_used_today),
    'reset_at', v_reset_at
  );
END;
$$ LANGUAGE plpgsql;

GRANT EXECUTE ON FUNCTION log_n8n_execution(uuid, text, text, integer, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION check_n8n_rate_limit(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION check_n8n_rate_limit(uuid, text) TO service_role;

COMMENT ON TABLE n8n_usage_log IS 'Per-tenant n8n workflow execution log for rate limiting and billing';
COMMENT ON TABLE n8n_rate_limits IS 'Default daily rate limits per workflow category';
