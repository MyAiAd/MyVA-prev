import { getProjectDetail } from '@/app/actions/getProjectDetail';
import { notFound } from 'next/navigation';
import PrdEditor from './PrdEditor';

export default async function PrdPage({ params }: { params: { id: string } }) {
  const project = await getProjectDetail(params.id);

  if (!project) {
    notFound();
  }

  return <PrdEditor projectId={project.id} initialContent={project.prd_content} />;
}
