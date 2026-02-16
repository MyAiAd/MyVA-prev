-- Migration: Add parent wheel tracking for drill-downs
-- Allows wheels to reference a parent wheel and category (prescriptive wheels from drill-downs)

ALTER TABLE wheels
ADD COLUMN IF NOT EXISTS parent_wheel_id uuid REFERENCES wheels(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS parent_category_id uuid REFERENCES categories(id) ON DELETE CASCADE;

-- Index for parent lookups
CREATE INDEX IF NOT EXISTS idx_wheels_parent ON wheels(parent_wheel_id);

-- Comment
COMMENT ON COLUMN wheels.parent_wheel_id IS 'For drill-down wheels: the parent descriptive wheel';
COMMENT ON COLUMN wheels.parent_category_id IS 'For drill-down wheels: the parent category that was drilled into';
