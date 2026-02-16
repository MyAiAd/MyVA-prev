-- Migration 065: Create RLS policies for Life Wheel tables
-- Implements Row-Level Security for wheels, categories, ratings, action_plans

-- ============================================================================
-- Wheels Table RLS
-- Users can only CRUD their own wheels
-- ============================================================================

ALTER TABLE wheels ENABLE ROW LEVEL SECURITY;

-- Users can view their own wheels
CREATE POLICY wheels_select_own ON wheels
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own wheels
CREATE POLICY wheels_insert_own ON wheels
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can update their own wheels
CREATE POLICY wheels_update_own ON wheels
  FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Users can delete their own wheels
CREATE POLICY wheels_delete_own ON wheels
  FOR DELETE
  USING (user_id = auth.uid());

-- ============================================================================
-- Categories Table RLS
-- Users can CRUD categories in their own wheels (via join)
-- ============================================================================

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

-- Users can view categories in their own wheels
CREATE POLICY categories_select_own ON categories
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM wheels
      WHERE wheels.id = categories.wheel_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can create categories in their own wheels
CREATE POLICY categories_insert_own ON categories
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM wheels
      WHERE wheels.id = wheel_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can update categories in their own wheels
CREATE POLICY categories_update_own ON categories
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM wheels
      WHERE wheels.id = categories.wheel_id
        AND wheels.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM wheels
      WHERE wheels.id = wheel_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can delete categories in their own wheels
CREATE POLICY categories_delete_own ON categories
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM wheels
      WHERE wheels.id = categories.wheel_id
        AND wheels.user_id = auth.uid()
    )
  );

-- ============================================================================
-- Ratings Table RLS
-- Users can CRUD ratings for categories in their own wheels (via 2 joins)
-- ============================================================================

ALTER TABLE ratings ENABLE ROW LEVEL SECURITY;

-- Users can view ratings for their own categories
CREATE POLICY ratings_select_own ON ratings
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = ratings.category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can create ratings for their own categories
CREATE POLICY ratings_insert_own ON ratings
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can update ratings for their own categories
CREATE POLICY ratings_update_own ON ratings
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = ratings.category_id
        AND wheels.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can delete ratings for their own categories
CREATE POLICY ratings_delete_own ON ratings
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = ratings.category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- ============================================================================
-- Action Plans Table RLS
-- Users can CRUD action plans for categories in their own wheels
-- ============================================================================

ALTER TABLE action_plans ENABLE ROW LEVEL SECURITY;

-- Users can view action plans for their own categories
CREATE POLICY action_plans_select_own ON action_plans
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = action_plans.category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can create action plans for their own categories
CREATE POLICY action_plans_insert_own ON action_plans
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can update action plans for their own categories
CREATE POLICY action_plans_update_own ON action_plans
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = action_plans.category_id
        AND wheels.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- Users can delete action plans for their own categories
CREATE POLICY action_plans_delete_own ON action_plans
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM categories
      JOIN wheels ON wheels.id = categories.wheel_id
      WHERE categories.id = action_plans.category_id
        AND wheels.user_id = auth.uid()
    )
  );

-- ============================================================================
-- Note: RLS policies for other tables already created in their respective migrations:
-- - accountability_partners (migration 059)
-- - encouragements (migration 059)
-- - templates (migration 059)
-- - data_deletion_requests (migration 059)
-- - projects (migration 060)
-- - build_jobs (migration 061)
-- - agent_sessions (migration 062)
-- - agent_messages (migration 062)
-- - user_connections (migration 063)
-- ============================================================================
