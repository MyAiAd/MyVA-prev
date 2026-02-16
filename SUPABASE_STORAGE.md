# Supabase Storage Configuration for MyVA
# US-094: Build Artifacts Storage

## Create Storage Bucket

Run these commands in Supabase SQL Editor or via Supabase CLI:

```sql
-- Create build-artifacts bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('build-artifacts', 'build-artifacts', false)
ON CONFLICT (id) DO NOTHING;

-- RLS Policy: Users can only access their own build artifacts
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
```

## File Naming Convention

Build artifacts are stored with this path structure:
```
{user_id}/{project_id}/build-{job_id}.zip
```

Example:
```
a1b2c3d4-5678-90ab-cdef-1234567890ab/proj-123/build-job-456.zip
```

## Access from Application

### Upload (from Ralphy worker after build)

```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Upload build artifact
const filePath = `${userId}/${projectId}/build-${jobId}.zip`;
const { data, error } = await supabase.storage
  .from('build-artifacts')
  .upload(filePath, zipFileBuffer, {
    contentType: 'application/zip',
    upsert: true
  });

if (!error) {
  // Get public URL (signed, 24-hour expiry)
  const { data: signedUrl } = await supabase.storage
    .from('build-artifacts')
    .createSignedUrl(filePath, 86400); // 24 hours
  
  // Store signedUrl in build_jobs.zip_download_url
}
```

### Download (from client)

```typescript
// In build progress page
const response = await fetch('/api/builds/[jobId]/download');
const blob = await response.blob();
const url = window.URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = `build-${jobId}.zip`;
a.click();
```

## API Route for Download

```typescript
// app/api/builds/[jobId]/download/route.ts
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(
  request: NextRequest,
  { params }: { params: { jobId: string } }
) {
  const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_KEY!
  );

  // Get build job
  const { data: job } = await supabase
    .from('build_jobs')
    .select('*')
    .eq('id', params.jobId)
    .single();

  if (!job || !job.zip_download_url) {
    return NextResponse.json({ error: 'Build not found' }, { status: 404 });
  }

  // Redirect to signed URL
  return NextResponse.redirect(job.zip_download_url);
}
```

## Cleanup Policy

Build artifacts can be automatically cleaned up after a certain period:

```sql
-- Create function to delete old artifacts (older than 30 days)
CREATE OR REPLACE FUNCTION cleanup_old_build_artifacts()
RETURNS void AS $$
BEGIN
  DELETE FROM storage.objects
  WHERE bucket_id = 'build-artifacts'
  AND created_at < now() - interval '30 days';
END;
$$ LANGUAGE plpgsql;

-- Schedule via pg_cron (if enabled)
-- SELECT cron.schedule('cleanup-old-builds', '0 2 * * *', 'SELECT cleanup_old_build_artifacts()');
```

## Alternative: Expire After Download

If you want artifacts to expire after first download, use single-use signed URLs:

```typescript
// Generate URL with 1-hour expiry
const { data: signedUrl } = await supabase.storage
  .from('build-artifacts')
  .createSignedUrl(filePath, 3600); // 1 hour

// After user downloads, delete the file
await supabase.storage
  .from('build-artifacts')
  .remove([filePath]);
```

## Environment Variable

Make sure `.env.local` has:
```bash
SUPABASE_STORAGE_BUCKET=build-artifacts
```

## Verification

Test bucket creation:
```bash
# Via Supabase CLI
supabase storage ls

# Should show: build-artifacts
```

Test upload:
```bash
# Via Supabase CLI
echo "test" > test.txt
supabase storage cp test.txt build-artifacts/test.txt
supabase storage ls build-artifacts
```
