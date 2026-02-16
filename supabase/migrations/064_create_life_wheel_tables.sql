-- Migration 064: Create Life Wheel tables and add project_id
-- Core tables: wheels, categories, ratings, action_plans
-- US-015: Add project_id to wheels table for MyVA project association

-- ============================================================================
-- Wheels Table
-- Represents a Life Wheel assessment with multiple categories
-- ============================================================================

CREATE TABLE IF NOT EXISTS wheels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL, -- US-015: associate with projects
  title text NOT NULL CHECK (char_length(title) >= 1 AND char_length(title) <= 200),
  description text CHECK (char_length(description) <= 1000),
  template_id uuid REFERENCES templates(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_wheels_user ON wheels(user_id);
CREATE INDEX IF NOT EXISTS idx_wheels_project ON wheels(project_id);
CREATE INDEX IF NOT EXISTS idx_wheels_updated ON wheels(user_id, updated_at DESC);

-- Trigger to auto-update updated_at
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

COMMENT ON TABLE wheels IS 'Life Wheel assessments with optional project association';
COMMENT ON COLUMN wheels.project_id IS 'Optional link to MyVA project (null for standalone wheels)';

-- ============================================================================
-- Categories Table
-- Individual categories within a Life Wheel (e.g., Health, Career)
-- ============================================================================

CREATE TABLE IF NOT EXISTS categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wheel_id uuid NOT NULL REFERENCES wheels(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 100),
  description text CHECK (char_length(description) <= 500),
  color text, -- Hex color for visualization
  order_index smallint NOT NULL CHECK (order_index >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_categories_wheel ON categories(wheel_id, order_index);

-- Unique constraint: no duplicate names within a wheel
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_wheel_name ON categories(wheel_id, LOWER(name));

COMMENT ON TABLE categories IS 'Categories within a Life Wheel (3-12 per wheel)';
COMMENT ON COLUMN categories.color IS 'Hex color for wheel visualization (e.g., #FF5733)';
COMMENT ON COLUMN categories.order_index IS 'Position in wheel (0-11 for clockwise ordering)';

-- ============================================================================
-- Ratings Table
-- Happiness ratings for categories over time (1-10 scale)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating >= 1 AND rating <= 10),
  note text CHECK (char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ratings_category ON ratings(category_id, created_at DESC);

COMMENT ON TABLE ratings IS 'Happiness ratings for categories (1-10 scale, tracked over time)';
COMMENT ON COLUMN ratings.rating IS 'Happiness/satisfaction rating from 1 (low) to 10 (high)';
COMMENT ON COLUMN ratings.note IS 'Optional note explaining the rating';

-- ============================================================================
-- Action Plans Table
-- Commitments to improve specific categories (+1 improvement plans)
-- ============================================================================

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
  
  -- Target should be higher than current (improvement)
  CONSTRAINT target_gt_current CHECK (target_rating > current_rating)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_action_plans_category ON action_plans(category_id);
CREATE INDEX IF NOT EXISTS idx_action_plans_status ON action_plans(status, deadline);
CREATE INDEX IF NOT EXISTS idx_action_plans_deadline ON action_plans(deadline) WHERE status = 'active';

COMMENT ON TABLE action_plans IS 'Action plans for category improvement (+1 or more rating points)';
COMMENT ON COLUMN action_plans.goal IS 'Specific, actionable goal to improve this category';
COMMENT ON COLUMN action_plans.current_rating IS 'Rating when action plan was created';
COMMENT ON COLUMN action_plans.target_rating IS 'Desired rating after completing the action plan';
COMMENT ON COLUMN action_plans.deadline IS 'Optional deadline for completing the action plan';
COMMENT ON COLUMN action_plans.status IS 'active, completed, cancelled, or missed (past deadline)';

-- ============================================================================
-- Grant permissions
-- ============================================================================

GRANT ALL ON wheels TO authenticated;
GRANT ALL ON categories TO authenticated;
GRANT ALL ON ratings TO authenticated;
GRANT ALL ON action_plans TO authenticated;
