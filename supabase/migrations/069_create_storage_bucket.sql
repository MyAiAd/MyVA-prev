-- Migration 069: Create Supabase Storage bucket for build artifacts
-- US-094: Zip download from Supabase Storage

-- Create build-artifacts bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'build-artifacts',
  'build-artifacts',
  false,
  104857600, -- 100 MB max file size
  ARRAY['application/zip', 'application/x-zip-compressed']
)
ON CONFLICT (id) DO NOTHING;

-- RLS Policy: Users can only access their own build artifacts
-- File path structure: {user_id}/{project_id}/build-{job_id}.zip

CREATE POLICY "Users can read own build artifacts"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'build-artifacts' 
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can upload own build artifacts"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'build-artifacts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can update own build artifacts"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'build-artifacts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

CREATE POLICY "Users can delete own build artifacts"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'build-artifacts'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- Add comment
COMMENT ON TABLE storage.buckets IS 'Storage buckets including build-artifacts for Ralphy build output';
