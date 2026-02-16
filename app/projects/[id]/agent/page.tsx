import { notFound } from 'next/navigation';
import { getProjectDetail } from '@/app/actions/getProjectDetail';
import AgentChatClient from './AgentChatClient';

export default async function AgentChatPage({
  params,
}: {
  params: { id: string };
}) {
  const project = await getProjectDetail(params.id);

  if (!project) {
    notFound();
  }

  return <AgentChatClient project={project} />;
}
