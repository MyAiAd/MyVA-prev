import { notFound } from 'next/navigation';
import { getProjectDetail } from '@/app/actions/getProjectDetail';
import ProjectDetailClient from './ProjectDetailClient';

export default async function ProjectDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const project = await getProjectDetail(params.id);

  if (!project) {
    notFound();
  }

  return <ProjectDetailClient project={project} />;
}
