-- Migration: Enhance action_plans table for PRD requirements
-- Adds user_id, wheel_id, action_verb, what_it_takes columns
-- Updates status enum values

-- Add new columns
ALTER TABLE action_plans 
  ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS wheel_id uuid REFERENCES wheels(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS action_verb text,
  ADD COLUMN IF NOT EXISTS what_it_takes text,
  ADD COLUMN IF NOT EXISTS new_rating_after_completion smallint CHECK (new_rating_after_completion >= 1 AND new_rating_after_completion <= 10);

-- Drop old status constraint and add new one with updated values
ALTER TABLE action_plans DROP CONSTRAINT IF EXISTS action_plans_status_check;
ALTER TABLE action_plans ADD CONSTRAINT action_plans_status_check 
  CHECK (status IN ('pending', 'in_progress', 'completed', 'overdue', 'abandoned'));

-- Update existing rows to set user_id from category ownership
UPDATE action_plans ap
SET user_id = w.user_id
FROM categories c
JOIN wheels w ON c.wheel_id = w.id
WHERE ap.category_id = c.id
AND ap.user_id IS NULL;

-- Update existing rows to set wheel_id from category
UPDATE action_plans ap
SET wheel_id = c.wheel_id
FROM categories c
WHERE ap.category_id = c.id
AND ap.wheel_id IS NULL;

-- Make user_id NOT NULL now that data is populated
ALTER TABLE action_plans ALTER COLUMN user_id SET NOT NULL;

-- Update status values from old to new
UPDATE action_plans SET status = 'pending' WHERE status = 'active';
UPDATE action_plans SET status = 'abandoned' WHERE status = 'cancelled';
UPDATE action_plans SET status = 'overdue' WHERE status = 'missed';

-- Create index on user_id for query performance
CREATE INDEX IF NOT EXISTS idx_action_plans_user ON action_plans(user_id);
CREATE INDEX IF NOT EXISTS idx_action_plans_wheel ON action_plans(wheel_id);

-- Update comment
COMMENT ON COLUMN action_plans.status IS 'pending, in_progress, completed, overdue, or abandoned';
COMMENT ON COLUMN action_plans.user_id IS 'Owner of the action plan (denormalized from wheel ownership)';
COMMENT ON COLUMN action_plans.wheel_id IS 'Wheel this action plan belongs to (denormalized)';
COMMENT ON COLUMN action_plans.action_verb IS 'Verb-first action statement';
COMMENT ON COLUMN action_plans.what_it_takes IS 'User reflection on what it would take to improve';
COMMENT ON COLUMN action_plans.new_rating_after_completion IS 'Rating after completing the action (for tracking actual progress)';
