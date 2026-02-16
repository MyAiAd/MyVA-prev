-- Migration 059: Create Life Wheel auxiliary tables
-- Creates: accountability_partners, encouragements, templates, data_deletion_requests
-- For: MyVA Life Wheel feature (Phase 1A)

-- ============================================================================
-- Accountability Partners Table
-- Allows users to share Life Wheel progress with accountability partners
-- ============================================================================

CREATE TABLE IF NOT EXISTS accountability_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  partner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  
  -- Constraints
  CONSTRAINT different_users CHECK (owner_user_id != partner_user_id),
  CONSTRAINT unique_partnership UNIQUE (owner_user_id, partner_user_id)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_accountability_owner ON accountability_partners(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_accountability_partner ON accountability_partners(partner_user_id);
CREATE INDEX IF NOT EXISTS idx_accountability_active ON accountability_partners(owner_user_id, partner_user_id) 
  WHERE revoked_at IS NULL;

-- RLS Policies
ALTER TABLE accountability_partners ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS accountability_owner_all ON accountability_partners;
DROP POLICY IF EXISTS accountability_partner_view ON accountability_partners;

-- Owner can view/create/revoke their own partnerships
CREATE POLICY accountability_owner_all ON accountability_partners
  FOR ALL
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

-- Partner can view partnerships where they are the partner
CREATE POLICY accountability_partner_view ON accountability_partners
  FOR SELECT
  USING (partner_user_id = auth.uid());

COMMENT ON TABLE accountability_partners IS 'Tracks accountability partnerships for Life Wheel progress sharing';

-- ============================================================================
-- Encouragements Table
-- Messages sent between accountability partners
-- ============================================================================

CREATE TABLE IF NOT EXISTS encouragements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  accountability_partner_id uuid NOT NULL REFERENCES accountability_partners(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (char_length(message) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_encouragements_partnership ON encouragements(accountability_partner_id);
CREATE INDEX IF NOT EXISTS idx_encouragements_created ON encouragements(created_at DESC);

-- RLS Policies
ALTER TABLE encouragements ENABLE ROW LEVEL SECURITY;

-- Drop existing policies
DROP POLICY IF EXISTS encouragements_view ON encouragements;
DROP POLICY IF EXISTS encouragements_partner_create ON encouragements;

-- Both owner and partner can view encouragements for their active partnerships
CREATE POLICY encouragements_view ON encouragements
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM accountability_partners ap
      WHERE ap.id = encouragements.accountability_partner_id
        AND (ap.owner_user_id = auth.uid() OR ap.partner_user_id = auth.uid())
        AND ap.revoked_at IS NULL
    )
  );

-- Only the partner can create encouragements (sending to the owner)
CREATE POLICY encouragements_partner_create ON encouragements
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM accountability_partners ap
      WHERE ap.id = accountability_partner_id
        AND ap.partner_user_id = auth.uid()
        AND ap.revoked_at IS NULL
    )
  );

COMMENT ON TABLE encouragements IS 'Encouragement messages sent by accountability partners';

-- ============================================================================
-- Templates Table
-- Life Wheel category templates (system and user-submitted)
-- ============================================================================

CREATE TABLE IF NOT EXISTS templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) <= 100),
  description text CHECK (char_length(description) <= 500),
  categories jsonb NOT NULL, -- Array of category names/descriptions
  is_system boolean NOT NULL DEFAULT false,
  is_public boolean NOT NULL DEFAULT false,
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  
  -- System templates must have no user_id
  CONSTRAINT system_templates_no_user CHECK (
    (is_system = true AND user_id IS NULL) OR 
    (is_system = false AND user_id IS NOT NULL)
  )
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_templates_user ON templates(user_id);
CREATE INDEX IF NOT EXISTS idx_templates_system ON templates(is_system) WHERE is_system = true;
CREATE INDEX IF NOT EXISTS idx_templates_public ON templates(is_public, approved_at) WHERE is_public = true;
CREATE INDEX IF NOT EXISTS idx_templates_submitted ON templates(submitted_at) WHERE submitted_at IS NOT NULL AND approved_at IS NULL;

-- RLS Policies
ALTER TABLE templates ENABLE ROW LEVEL SECURITY;

-- Drop existing policies
DROP POLICY IF EXISTS templates_system_view ON templates;
DROP POLICY IF EXISTS templates_public_view ON templates;
DROP POLICY IF EXISTS templates_own_view ON templates;
DROP POLICY IF EXISTS templates_create ON templates;
DROP POLICY IF EXISTS templates_update ON templates;
DROP POLICY IF EXISTS templates_delete ON templates;

-- Everyone can view system templates
CREATE POLICY templates_system_view ON templates
  FOR SELECT
  USING (is_system = true);

-- Everyone can view approved public templates
CREATE POLICY templates_public_view ON templates
  FOR SELECT
  USING (is_public = true AND approved_at IS NOT NULL);

-- Users can view their own templates
CREATE POLICY templates_own_view ON templates
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own templates
CREATE POLICY templates_create ON templates
  FOR INSERT
  WITH CHECK (user_id = auth.uid() AND is_system = false);

-- Users can update their own non-system templates
CREATE POLICY templates_update ON templates
  FOR UPDATE
  USING (user_id = auth.uid() AND is_system = false)
  WITH CHECK (user_id = auth.uid() AND is_system = false);

-- Users can delete their own non-system templates
CREATE POLICY templates_delete ON templates
  FOR DELETE
  USING (user_id = auth.uid() AND is_system = false);

-- Super admins can manage all templates (requires super_admin role check in app logic)
-- Note: This would typically be enforced at the application level with service role key

COMMENT ON TABLE templates IS 'Life Wheel category templates (system and user-created)';
COMMENT ON COLUMN templates.categories IS 'JSONB array of category objects with name, description, etc.';

-- ============================================================================
-- Data Deletion Requests Table
-- GDPR compliance: tracks user data deletion requests with 7-day grace period
-- ============================================================================

CREATE TABLE IF NOT EXISTS data_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  execute_at timestamptz NOT NULL, -- typically requested_at + 7 days
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'cancelled', 'executed'))
);

-- Only one active deletion request per user (partial unique index)
CREATE UNIQUE INDEX IF NOT EXISTS unique_pending_deletion_per_user 
  ON data_deletion_requests(user_id) 
  WHERE status = 'pending';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_deletion_user ON data_deletion_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_deletion_execute ON data_deletion_requests(execute_at) 
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_deletion_status ON data_deletion_requests(status);

-- RLS Policies
ALTER TABLE data_deletion_requests ENABLE ROW LEVEL SECURITY;

-- Drop existing policies
DROP POLICY IF EXISTS deletion_requests_own_view ON data_deletion_requests;
DROP POLICY IF EXISTS deletion_requests_create ON data_deletion_requests;
DROP POLICY IF EXISTS deletion_requests_cancel ON data_deletion_requests;

-- Users can view their own deletion requests
CREATE POLICY deletion_requests_own_view ON data_deletion_requests
  FOR SELECT
  USING (user_id = auth.uid());

-- Users can create their own deletion requests
CREATE POLICY deletion_requests_create ON data_deletion_requests
  FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Users can cancel (update) their own pending deletion requests
CREATE POLICY deletion_requests_cancel ON data_deletion_requests
  FOR UPDATE
  USING (user_id = auth.uid() AND status = 'pending')
  WITH CHECK (user_id = auth.uid() AND status IN ('pending', 'cancelled'));

COMMENT ON TABLE data_deletion_requests IS 'GDPR data deletion requests with 7-day grace period';
COMMENT ON COLUMN data_deletion_requests.execute_at IS 'When the deletion will be executed (typically 7 days after request)';

-- ============================================================================
-- Grant permissions
-- ============================================================================

-- Grant authenticated users access to these tables
GRANT ALL ON accountability_partners TO authenticated;
GRANT ALL ON encouragements TO authenticated;
GRANT ALL ON templates TO authenticated;
GRANT ALL ON data_deletion_requests TO authenticated;
