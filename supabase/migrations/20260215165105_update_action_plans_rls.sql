-- Migration: Update action_plans RLS policies to use user_id directly
-- Simplifies policy checks now that user_id is denormalized on action_plans

-- Drop old policies
DROP POLICY IF EXISTS action_plans_select_own ON action_plans;
DROP POLICY IF EXISTS action_plans_insert_own ON action_plans;
DROP POLICY IF EXISTS action_plans_update_own ON action_plans;
DROP POLICY IF EXISTS action_plans_delete_own ON action_plans;

-- Create new simplified policies using user_id
CREATE POLICY action_plans_select_own ON action_plans
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY action_plans_insert_own ON action_plans
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY action_plans_update_own ON action_plans
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY action_plans_delete_own ON action_plans
  FOR DELETE
  USING (auth.uid() = user_id);
