-- Seed system templates for Life Wheel categories
-- These are pre-defined templates that all users can access

-- Insert 5 system templates (idempotent - only inserts if not exists)

-- 1. General Life
INSERT INTO templates (id, user_id, title, description, categories, is_system, is_public, approved_at)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  NULL,
  'General Life',
  'A balanced view of all major life areas',
  jsonb_build_array(
    jsonb_build_object('name', 'Health & Fitness'),
    jsonb_build_object('name', 'Career & Work'),
    jsonb_build_object('name', 'Finances'),
    jsonb_build_object('name', 'Relationships'),
    jsonb_build_object('name', 'Family'),
    jsonb_build_object('name', 'Personal Growth'),
    jsonb_build_object('name', 'Fun & Recreation'),
    jsonb_build_object('name', 'Home & Environment'),
    jsonb_build_object('name', 'Community & Contribution'),
    jsonb_build_object('name', 'Spirituality'),
    jsonb_build_object('name', 'Mental Health'),
    jsonb_build_object('name', 'Creative Expression')
  ),
  true,
  true,
  now()
)
ON CONFLICT (id) DO NOTHING;

-- 2. Money & Finance
INSERT INTO templates (id, user_id, title, description, categories, is_system, is_public, approved_at)
VALUES (
  '00000000-0000-0000-0000-000000000002',
  NULL,
  'Money & Finance',
  'Focus on financial health and wealth building',
  jsonb_build_array(
    jsonb_build_object('name', 'Income'),
    jsonb_build_object('name', 'Savings'),
    jsonb_build_object('name', 'Investments'),
    jsonb_build_object('name', 'Debt Management'),
    jsonb_build_object('name', 'Budgeting'),
    jsonb_build_object('name', 'Financial Planning'),
    jsonb_build_object('name', 'Emergency Fund'),
    jsonb_build_object('name', 'Retirement'),
    jsonb_build_object('name', 'Insurance'),
    jsonb_build_object('name', 'Tax Planning'),
    jsonb_build_object('name', 'Financial Education'),
    jsonb_build_object('name', 'Passive Income')
  ),
  true,
  true,
  now()
)
ON CONFLICT (id) DO NOTHING;

-- 3. Health & Wellness
INSERT INTO templates (id, user_id, title, description, categories, is_system, is_public, approved_at)
VALUES (
  '00000000-0000-0000-0000-000000000003',
  NULL,
  'Health & Wellness',
  'Comprehensive view of physical and mental health',
  jsonb_build_array(
    jsonb_build_object('name', 'Exercise'),
    jsonb_build_object('name', 'Nutrition'),
    jsonb_build_object('name', 'Sleep'),
    jsonb_build_object('name', 'Mental Health'),
    jsonb_build_object('name', 'Stress Management'),
    jsonb_build_object('name', 'Medical Care'),
    jsonb_build_object('name', 'Hydration'),
    jsonb_build_object('name', 'Preventive Care'),
    jsonb_build_object('name', 'Energy Levels'),
    jsonb_build_object('name', 'Body Image'),
    jsonb_build_object('name', 'Mindfulness'),
    jsonb_build_object('name', 'Recovery & Rest')
  ),
  true,
  true,
  now()
)
ON CONFLICT (id) DO NOTHING;

-- 4. Career & Purpose
INSERT INTO templates (id, user_id, title, description, categories, is_system, is_public, approved_at)
VALUES (
  '00000000-0000-0000-0000-000000000004',
  NULL,
  'Career & Purpose',
  'Professional growth and finding meaning in work',
  jsonb_build_array(
    jsonb_build_object('name', 'Skills Development'),
    jsonb_build_object('name', 'Work-Life Balance'),
    jsonb_build_object('name', 'Income'),
    jsonb_build_object('name', 'Career Growth'),
    jsonb_build_object('name', 'Job Satisfaction'),
    jsonb_build_object('name', 'Networking'),
    jsonb_build_object('name', 'Leadership'),
    jsonb_build_object('name', 'Purpose & Meaning'),
    jsonb_build_object('name', 'Creativity at Work'),
    jsonb_build_object('name', 'Work Environment'),
    jsonb_build_object('name', 'Professional Relationships'),
    jsonb_build_object('name', 'Recognition & Impact')
  ),
  true,
  true,
  now()
)
ON CONFLICT (id) DO NOTHING;

-- 5. Relationships & Social
INSERT INTO templates (id, user_id, title, description, categories, is_system, is_public, approved_at)
VALUES (
  '00000000-0000-0000-0000-000000000005',
  NULL,
  'Relationships & Social',
  'Nurturing connections with family, friends, and community',
  jsonb_build_array(
    jsonb_build_object('name', 'Family'),
    jsonb_build_object('name', 'Friends'),
    jsonb_build_object('name', 'Romantic Partner'),
    jsonb_build_object('name', 'Social Life'),
    jsonb_build_object('name', 'Communication'),
    jsonb_build_object('name', 'Boundaries'),
    jsonb_build_object('name', 'Trust'),
    jsonb_build_object('name', 'Quality Time'),
    jsonb_build_object('name', 'Conflict Resolution'),
    jsonb_build_object('name', 'Community'),
    jsonb_build_object('name', 'Networking'),
    jsonb_build_object('name', 'Giving Back')
  ),
  true,
  true,
  now()
)
ON CONFLICT (id) DO NOTHING;
