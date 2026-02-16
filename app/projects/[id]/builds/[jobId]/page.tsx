import { createClient } from '@/lib/database';
import { notFound } from 'next/navigation';
import BuildProgress from './BuildProgress';

export default async function BuildJobPage({
  params,
}: {
  params: { id: string; jobId: string };
}) {
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    notFound();
  }

  const { data: job, error } = await supabase
    .from('build_jobs')
    .select('*')
    .eq('id', params.jobId)
    .eq('project_id', params.id)
    .eq('user_id', user.id)
    .single();

  if (error || !job) {
    notFound();
  }

  return <BuildProgress projectId={params.id} jobId={params.jobId} initialJob={job} />;
}
